/**
 * The bot's position evaluation: one `GameState` in, one number out, from a
 * single seat's point of view. Higher is better for `me`.
 *
 * It's a weighted sum of per-player features, scored as *yours minus your
 * opponents'* — a wrath that costs you two creatures and an opponent six is a
 * gain, and only a relative score can see that.
 *
 * ## Why the feature list is longer than it looks like it needs to be
 *
 * The obvious vector — life, cards in hand, creatures, power — makes the bot
 * catatonic, and measurably so: a land drop under those features is one fewer
 * card in hand and *nothing else*, so it scores strictly negative and a bot
 * that acts on improvement never plays a land, never casts a spell, and
 * passes every window. It loses every game without taking a single action.
 *
 * Every resource an action can convert a card *into* therefore needs a term,
 * or that action is invisible — and every way of losing (life, commander
 * damage, decking) needs one too, or the bot can't see it coming. See
 * `docs/plans/smarter-bots.md` for the numbers.
 *
 * ## Conventions
 *
 * Every weight is positive: a feature that is a *cost* (commander damage taken,
 * commander tax) is subtracted rather than carrying a negative weight.
 *
 * Features are computed at the end of a simulated turn (see `simulate.ts`),
 * which decides what's worth measuring: summoning sickness always wears off
 * before the creature's controller could next attack, so it isn't a term, but
 * whether a creature is left *untapped* — able to block on the turns in
 * between — is.
 */

import type { CardRegistry } from "../cards.js";
import { deckBias, ownCardWorth } from "../deck-bias.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { phasedOutIds } from "../state.js";
import type { GameObject, GameState } from "../state.js";
import { suspendComputedCache } from "../characteristics.js";
import { comboWorth } from "./combo-worth.js";
import { FEATURE_KEYS, featureSign, playerFeatures, roundOf, theyWinFirst } from "./features.js";
import type { PlayerFeatures } from "./features.js";
import { losesByNextUpkeep, losesToNextDraw } from "./next-upkeep.js";

/**
 * Per-feature multipliers, set by scenarios and four-player sweeps
 * (`docs/bot-methods.md`, "Evaluation weights").
 *
 * The weights are genuinely load-bearing rather than decoration — `lands`
 * alone moved a 30-game match from 2W-28L to 16W-14L purely by crossing the
 * threshold where a land drop outweighs the card it cost.
 */
export interface EvalWeights {
  readonly life: number;
  /**
   * Subtracted: how far below `LIFE_DANGER_AT` this player's life has fallen —
   * the bend that linear `life` structurally cannot make. See the constant in
   * `features.ts` for why it's a separate additive term rather than a
   * transform of `life`; at 0 the evaluation is exactly what it was before it
   * existed.
   */
  readonly lifeDanger: number;
  /** Subtracted: the most combat damage taken from any one commander — 21
   * of it loses the game however much life is left (rule 903.10a) — or the
   * player's poison counters on the same scale, whichever is nearer a loss
   * (ten poison is 21). Squared over 21 (`features.ts`), so 21 is still 21. */
  readonly commanderDamage: number;
  /** Cards in hand, whatever they are. Public for every player. */
  readonly hand: number;
  /** Total mana value of the nonland cards in *your own* hand — what the hand
   * actually holds. Hidden information for an opponent, so only ever scored
   * for `me`; see "Known: the bot cheats" in the plan for why that matters. */
  readonly handManaValue: number;
  readonly creatures: number;
  readonly power: number;
  readonly toughness: number;
  /** Power that's hard to block: flying, menace, trample, fear, intimidate,
   * unblockable. */
  readonly evasivePower: number;
  /** Combat and protection keywords on creatures (first strike, double
   * strike, deathtouch, lifelink, vigilance, indestructible, hexproof,
   * shroud), one per keyword per creature. */
  readonly combatKeywords: number;
  /** Creatures left untapped and able to block. */
  readonly untappedCreatures: number;
  /** Lands up to `landCap`. */
  readonly lands: number;
  /** Where lands stop paying full value — the 12th land is worth less than
   * the 4th. Not a multiplier: a threshold. */
  readonly landCap: number;
  /** Lands beyond `landCap`. */
  readonly extraLands: number;
  /** Untapped permanents with a printed `{T}` mana ability — mana held up for
   * instant-speed plays on an opponent's turn. */
  readonly untappedMana: number;
  /** Permanents that are neither lands nor creatures. */
  readonly otherPermanents: number;
  /** Noncreature permanents that can regenerate another of ours worth keeping
   * (`guardsAnother`, `bot/features.ts`): Welding Jar with an Equipment out. */
  readonly guards: number;
  /** Permanents that tap to answer an attacking creature (`answersAttackers`,
   * `bot/features.ts`: Maze of Ith), there for the next attack on us: untapped,
   * or untapping before anyone attacks again, while an opponent has a
   * creature. */
  readonly shields: number;
  /** Total mana value of nonland permanents — a Sol Ring and a six-drop
   * enchantment aren't the same one permanent. */
  readonly permanentManaValue: number;
  /** Loyalty on planeswalkers. */
  readonly loyalty: number;
  /** Counters other than +1/+1 and -1/-1 (already in P/T), loyalty (above),
   * and the bookkeeping kinds lore and time — charge, oil, experience… */
  readonly counters: number;
  readonly library: number;
  /** Subtracted: how far below `LIBRARY_DANGER_AT` this library has fallen.
   * The mirror of `lifeDanger`, and for the same reason — drawing from an
   * empty library loses the game (rule 104.3c), which linear `library` prices
   * the same as losing a card off the top of a full one. */
  readonly libraryDanger: number;
  readonly graveyard: number;
  /** Graveyard cards that can be cast or activated from there: flashback
   * (printed or granted), escape, disturb, graveyard-zone abilities, and
   * those a permanent of ours lets us play, as many as it lets us play in a
   * turn (Gisa and Geralf's one Zombie, Muldrotha's one of each permanent
   * type — `reachedFromGraveyard`, `bot/features.ts`). */
  readonly graveyardCastable: number;
  readonly energy: number;
  /** Being the monarch — a card every end step until someone takes it. */
  readonly monarch: number;
  /** Having the initiative (rule 726) — a room of Undercity every upkeep
   * until combat damage takes it; what makes attacking its holder worth
   * more than the damage, and holding it worth defending. */
  readonly initiative: number;
  readonly emblems: number;
  /** Subtracted: commander casts from the command zone so far, each of which
   * makes the next cast {2} dearer (rule 903.8). */
  readonly commanderTax: number;
  /** Mana a turn from nonland permanents, net of what tapping them costs:
   * Sol Ring 2, a Signet 1, a dork 1. Lands have their own terms; before
   * this, a rock was only a permanent, and the audit priced Sol Ring below a
   * Forest. */
  readonly nonlandMana: number;
  /** Cards a round of the table that permanents keep drawing their
   * controller — an upkeep draw (Phyrexian Arena, 1), a draw off each
   * opponent's spell (Rhystic Study, half a card per opponent, since they can
   * pay), a repeatable draw ability. See `drawRate` in `features.ts`. */
  readonly drawEngines: number;
  /** Our commanders on the battlefield under our control: the one card a
   * deck is built around, which `creatures` scores like any other. */
  readonly commanderOnBoard: number;
  /** Our commanders, each by its mana value, by how near it is to being cast
   * next turn: one waiting in the command zone 1 when the mana we control and
   * one land drop from hand pay its whole cost in its colours, else a quarter
   * of the share they pay; one already out 1 (`land-colors.ts`'s
   * `commanderReadiness`). */
  readonly commanderReady: number;
  /** What an opponent's permanents known to be in their hand bring once cast
   * again, in points already (`coming-back.ts`): a bounced one is not gone.
   * Theirs only. */
  readonly comingBack: number;
  /** Subtracted: the combat damage of creatures that can't attack (Pacifism,
   * defender). At `power`'s weight it takes back exactly what `power` gives
   * them. */
  readonly idlePower: number;
  /** Identical noncreature tokens past `TOKEN_CAP` (features.ts) — the
   * fifth Treasure of a pile on. At `otherPermanents`' weight it scores exactly
   * as before the cap. */
  readonly extraTokens: number;
  /** Subtracted: the combat damage opponents' creatures could turn on us,
   * in full from a player who attacked us within the last round
   * (`features.ts`). */
  readonly threat: number;
  /** Counterspells in our hand (`features.ts`): what one could still answer,
   * on top of the card `hand` counts it as. */
  readonly answers: number;
  /** Noncreature tokens spent by sacrificing themselves — Treasure, Clue,
   * Food — up to `TOKEN_CAP` of a kind; past it they're `extraTokens`. One
   * use each, so worth less than a permanent that stays. */
  readonly resourceTokens: number;
  /** Creature tokens a round our permanents keep making (`features.ts`):
   * Hero of Bladehold, Young Pyromancer, Elspeth, Sun's Champion. */
  readonly tokenEngines: number;
  /** Removal spells in our hand during every player's first two turns
   * (`features.ts`), on top of the card `hand` counts each as: what holds a
   * Swords to Plowshares back from the first creature the table plays. */
  readonly earlyRemoval: number;
  /** Mana a turn from nonland permanents (`nonlandMana`), again, plus each
   * land past one per turn the player has begun (Rampant Growth's, Sakura-Tribe
   * Elder's), in the opening rounds only — in full through round 2, fading to
   * nothing by round 6 (`features.ts`): acceleration is worth most, to have
   * and to kill, before everyone has lands. */
  readonly earlyMana: number;
  /** Subtracted: creature tokens with at most 1 power and 1 toughness, whose
   * body `creatures` prices like any other (`features.ts`). */
  readonly smallTokens: number;
  /** Subtracted: life above `LIFE_SURPLUS_ABOVE` (30, `features.ts`) — the
   * part of `life` a point above it doesn't earn. At 0 the evaluation is
   * exactly what it was before it existed. */
  readonly lifeSurplus: number;
  /** What our permanents have shown they do, in cards a round past their
   * printed draw rate (`trackRecordOf` in `features.ts`): cards drawn off
   * them, and damage dealt opponents at a card per 4. The evidence for an
   * engine the printed stats undersell, so removal finds the creature that
   * has been drawing or connecting. */
  readonly trackRecord: number;
  /** How far our hand is above or below a hand of average cards, in cards
   * (`hand-worth.ts`): each card's quality less 1. Kept at `hand`'s weight,
   * so a card of quality 1 is worth exactly what `hand` says. */
  readonly handQuality: number;
  /** What our engines that make neither cards nor creatures keep paying, in
   * cards a round (`valueRate` in `features.ts`): resource tokens at four a
   * card (Smothering Tithe) and life taken from opponents at four a card
   * (Zulaport Cutthroat, Purphoros). */
  readonly valueEngines: number;
  /** What our passive permanents are worth beyond what the engine terms
   * already price, in points (`standingWorth` in `features.ts`): an
   * enchantment or artifact with a static or triggered ability is brought
   * up to about a vanilla creature of its mana value. */
  readonly standingEffects: number;
  /** Per card of quality the cards on top of our library that we know are
   * above an average draw, each counted by how soon it is drawn
   * (`libraryTopWorth` in `features.ts`). */
  readonly libraryTop: number;
  /** A standing trigger of ours that wins the game at an upkeep to come
   * (Test of Endurance, Felidar Sovereign), 0 to 1 by how near its `if` is
   * to holding (`winAheadOf` in `features.ts`). */
  readonly winAhead: number;
  /** Per land of ours the line has returned from the battlefield to our hand,
   * behind the first land there, while the board wants lands
   * (`lands-back.ts`). Below 0: `hand` counts each as a card, and only one is
   * played a turn. */
  readonly landsReturned: number;
  /** Subtracted: each point of life below 6 (`LIFE_BRINK_AT` in
   * `features.ts`), on top of `lifeDanger`: the points a ping takes. */
  readonly lifeBrink: number;
  /** The turns a player takes beyond one a round (`turnsAhead` in
   * `features.ts`), each in points already: a card, the mana untapped once
   * more and another attack. Less those they must skip. */
  readonly extraTurns: number;
  /** Cards outside the hand that are as good as in it, or nearly, as shares
   * of one (`exiledReach` and `drawsOnTheWay` in `features.ts`): those in
   * exile a player may still cast (an impulse draw's, a foretold or plotted
   * card, the creature whose adventure has been cast) and those a delayed
   * trigger will draw. */
  readonly cardsInReach: number;
  /** Subtracted: each mana already owed at the player's next upkeep to stay
   * in the game (a Pact's bill, `upkeep-bill.ts`). */
  readonly owedMana: number;
  /** How much the strongest opponent's score subtracts from yours. */
  readonly opponent: number;
  /** Added for each opponent eliminated, scaled by the round
   * (`eliminationShare`): a share of it early, all of it from round
   * `ELIMINATION_FULL_ROUND`. One fewer opponent is one fewer to beat, but
   * early on the cards a kill costs still matter more than the seat it
   * empties (the user, 2026-10-08). */
  readonly eliminations: number;
  /** How much the *average* of every other living opponent subtracts. Zero
   * at a two-player table, where there's no one else. */
  readonly otherOpponents: number;
  /** The share of what an answer takes from the player it hits that counts
   * where a permanent of ours was sacrificed for it (`isTrade` in
   * `interaction.ts`), with two opponents or more left. An answer counts what
   * it takes in full; in a trade our own loss is as real as theirs, and it is
   * ours alone while the gain is shared: were every player to lose the same
   * creature nobody's chances would change, so at three opponents one of
   * theirs is worth a third of one of ours. A half is where the trades full
   * bots made part best (128 in 617 games, each played on with it and without
   * over twelve deals, 2026-12-31): those that cost up to half of what they
   * took were worth 3.1 ± 2.2 points of win chance, the dearer ones -4.1 ± 3.3.
   * Never more than `TRADE_MOST` off: none of those trades took a bomb. */
  readonly trade: number;
  /** Not evaluation terms: what an opponent's commander, and each token a
   * round its token makers make, add to a removal's aim at them, where a
   * removal chooses among its targets (`bot/aim.ts`). Whether the removal
   * is fired at all is still the plain evaluation's: judged as terms of the
   * evaluation itself (2026-11-15, `bot:judge --kind removal`), they were
   * better every time they changed which permanent a removal took and worse
   * every time they fired one in place of developing.
   * From `bot:engines` (`docs/plans/bot-next-steps.md` step 7): of
   * everything on a board, a commander in play and then a token maker are
   * what come before a turn that brings far more than the board showed
   * (+7.4% and +5.6% to the chance of one on the strong decks, anything else
   * under 2%), and EDHREC rank and `engineScore` say nothing. */
  readonly opposingCommander: number;
  readonly opposingTokenEngines: number;
  /**
   * Not evaluation terms: the attack builder's crackback check
   * (`combat-math.ts`). How much of each opponent's all-out swing to expect
   * at us, beyond the next player's, which always counts in full — 1 means
   * everyone attacks us, 0 ignores all but the next player.
   */
  readonly crackbackParanoia: number;
  /** Life kept in reserve against crackback: an attack is unsafe once what
   * could come back gets within this much of lethal. Stands in for the
   * tricks, hasty creatures and removal the arithmetic doesn't model. */
  readonly crackbackMargin: number;
  /** How much harder the crackback lands than the board shows: the damage
   * through is scaled by 1 + this before it's held against our life, for the
   * pumps, counters, anthems and removal on blockers the arithmetic can't
   * see. Unlike the flat margin it grows with the threat, which is where the
   * deaths were: of the bot's full swings that passed the flat check, 2.7%
   * died before its next turn — 0.7% with a quarter of its life projected
   * through, 11% with three quarters or more — and those that died took a
   * median 25 against 10 projected (four-player self-play, 2026-10-05). */
  readonly crackbackGrowth: number;
  /** The least weight a later opponent's swing gets when it alone would
   * kill us (keeping `crackbackMargin`): a player who can take an elimination
   * mostly does, so `crackbackParanoia`'s share undercounts exactly those.
   * Measured before it: 166 full swings into such a board in 198 four-player
   * games passed the paranoia-weighted check, and 17% died before the bot's
   * next turn (2026-10-05). 0 leaves it to `crackbackParanoia`. */
  readonly crackbackKillShot: number;
}

export const DEFAULT_WEIGHTS: EvalWeights = {
  // A point of life costs 0.5 above `LIFE_DANGER_AT` (15) and 1.5 below it —
  // for opponents as for yourself, so damage that brings one into range is
  // worth three times what it was worth at 40. At a flat 1, every point was
  // half a card whatever the total: a card up for two life (Read the Bones,
  // Sign in Blood) scored exactly zero, and since ties go to passing, v2 never
  // cast either. Now it does down to 17 life ("pays life for cards while it
  // can spare it", "keeps its life when it is running out"). Benched against
  // the flat vector at four players over 400 games: 24.8% [20.8, 29.2] —
  // level, which is as much as 400 games can say
  // (`docs/plans/bot-effect-knowledge.md`, step 5).
  life: 0.5,
  lifeDanger: 1,
  commanderDamage: 2,
  hand: 2,
  // A tie-breaker, no more. At zero a Forest in hand was worth a Craw Wurm in
  // hand, so a forced discard with ten lands out threw away whichever came
  // first ("discards its extra land, not its bomb"). Any more and it starts to
  // cost casting, since a card's mana value in hand is what casting it gives
  // up — Sol Ring on turn one wins by only half a point — and at 0.3 (beside
  // `untappedMana` 0.1) it cost 8 points of win rate at four players (36% ->
  // 28%, the plan's Phase 1 notes). Hand-tuned to a scenario, step 8 of
  // `docs/plans/bot-effect-knowledge.md`, with `commanderOnBoard` and
  // `otherOpponents` below: the three together benched 26.8% [22.7, 31.4]
  // against three of the vector without them, four players, 399 games —
  // level.
  handManaValue: 0.05,
  // `creatures` and `lands` absorb what the old catch-all `permanents` term
  // (0.5) gave them, so the first measurement of the new vector starts from
  // the same valuation of a creature and a land drop.
  creatures: 2.5,
  // Swept at **four players** — the format — 200 games per value against the
  // same mixed pod: 1.5 scored 18.2%, 1.0 22.6%, 0.75 23.1%, 0.5 **24.0%**,
  // 0.25 23.1%, against an even share of 25%. A clean peak at 0.5, worth +5.8
  // points over the 1.5 this shipped with since Phase 1, and cheaper per game.
  //
  // Two other things had been saying so for a while. `bot:audit --rollout`
  // priced a vanilla Craw Wurm at 31.50 against a Sol Ring's 9.00, which is
  // this weight at 1.5 doing exactly that. And a hand-written ramp-heavy style
  // that beat every tuned vector halved it. The only source that disagreed was
  // a fit to who won, which raised it to 2.03 — and a big board predicts
  // winning without being caused by valuing power highly.
  //
  // It hid for so long because every earlier measurement was two-player, where
  // a big creature really is most of the game. At four, a 6/4 attacking into
  // three opponents' blockers is a far worse deal than 1.5 claims.
  power: 0.5,
  toughness: 0.5,
  evasivePower: 0.5,
  combatKeywords: 0.5,
  untappedCreatures: 0.5,
  lands: 4.5,
  landCap: 7,
  // Must stay above `hand`: a land drop moves a card from hand to the
  // battlefield, so below it every land past the cap scores as a loss and the
  // bot stops making land drops in exactly the long games that need them.
  extraLands: 2.5,
  // Stays at 0. Raising it is tempting and backwards: it counts *your own*
  // untapped sources, so casting a two-drop taps two lands (-2) and gains at
  // most one source, making every spell look like a loss. Measured: Talisman
  // of Impulse went from -0.50 to -1.50 against passing at `untappedMana: 1`.
  // This is the "reads as a cost the moment the resource is spent" trap the
  // comment on `handManaValue` above describes.
  untappedMana: 0,
  // **Must not sit below `hand`.** A noncreature permanent was worth
  // `otherPermanents` + `permanentManaValue` (0.5/mv) on the battlefield
  // against `hand` (2.0) in hand, so *casting* one cost the bot points:
  // Sol Ring scored -1.00 against passing, a Talisman -0.50, a three-mana
  // rock exactly 0.00 — and ties go to passing. The artifact-heavy Rakdos
  // precon declined 82% of the early plays it could have made, which is the
  // "bot does nothing but land-pass" people actually see.
  //
  // The invariant is the same one `extraLands` has against `hand`, and for
  // the same reason: a card you have *deployed* cannot be worth less than the
  // card sitting in your hand, or the evaluation will refuse to deploy it.
  // Kept just under `creatures` (2.5) — a Sol Ring is not a body.
  otherPermanents: 2,
  // A Welding Jar out with something to protect, over the card in hand: at
  // mana value 0 the two scored the same and the tie went to passing. Only
  // while there's something to protect: with nothing, the Jar stays in hand
  // against an artifact wipe (the user, 2026-11-22). Half a point.
  guards: 0.5,
  // Maze of Ith untapped through the opponents' turns, over what tapping it
  // on our own turn buys: it went on its controller's own attackers, to
  // untap one after damage or to save a 1/1 Fish it had just attacked with,
  // and nothing counted it gone for the round (a friend's report, kept game
  // E7GY2-1, 2026-11-27). Above the token it saved (2.1) and below a real
  // creature or a hit of six: those are still what it is spent on.
  shields: 2.5,
  permanentManaValue: 0.5,
  loyalty: 1,
  counters: 0.5,
  library: 0.05,
  // **Must stay above `hand`** (with room for `handManaValue`): a draw moves
  // a card from library to hand, so below it every draw is a gain down to the
  // last card. At 0 a bot with The Great Henge, Temur Ascendancy and The One
  // Ring took every "you may draw" through an 86-card library and lost to
  // its own draw step (reported from a live game, 2026-11-14). At 3, a draw
  // that leaves fewer than `LIBRARY_DANGER_AT` cards costs more than the
  // card is worth, so optional draws stop there, fifteen draw steps from the
  // end. Not swept: a library that low is rare outside a draw engine or a
  // mill deck, where this is the point.
  libraryDanger: 3,
  graveyard: 0.05,
  graveyardCastable: 1,
  energy: 0.3,
  monarch: 3,
  initiative: 3,
  emblems: 3,
  // 2 a cast since 2026-12-10 (from 0.5): at 0.5 a fifth recast of Kaheera
  // into the Siege-Gang Commander that had just shot it outscored a creature
  // the ping couldn't kill (scenarios, "doesn't recast Kaheera…"). Benched
  // level: 25.2% [17.8, 34.5] over 102 four-player games against the build at
  // 0.5 (`bot:ab`).
  commanderTax: 2,
  // At 1 and 2 (with `commanderOnBoard` 2 and `idlePower` 0.5) it benched
  // 26.0% [21.9, 30.5] against three of the vector without it, four players,
  // 400 games — level (`docs/plans/bot-effect-knowledge.md`, step 5), so it sat
  // at 0. 0.5 since 2026-10-02: at 0 a mana rock's ongoing mana counted for
  // nothing, and the behaviour sweep found Sol Ring, Signets, Fellwar Stone
  // and Talismans held at the end of the bot's own turn — Sol Ring three turns
  // running with the spells it would have cast stuck in hand ("spends a
  // Treasure on Sol Ring", with `resourceTokens` below). 1 since 2026-12-11:
  // at 0.5 Braids, Cabal Minion's upkeep sacrifice took Sol Ring over an
  // Eager Cadet by 0.6 with five-drops to draw that only the Ring cast (the
  // rollouts pass our own seat, so this term is all that speaks for the
  // mana). Judged over six strong-deck games: no answer and no own-turn move
  // changed (`bot:judge --kind answers` and `priority`, `--weights`).
  nonlandMana: 1,
  // A card a round at 4 — about two cards, a couple of turns of Phyrexian
  // Arena — so an opponent's Rhystic Study is worth a Counterspell's reserve
  // (`answers`): at 0, countering one scored 1.4, below a Divination. Priced
  // by rate since 2026-09-28, so Rhystic Study at four players (1.5 a round)
  // is worth half again an Arena.
  drawEngines: 4,
  // A commander is the deck it leads, not a creature like any other. At zero
  // the bot killed a bigger vanilla creature rather than a commander one hit
  // from lethal commander damage ("kills the commander one hit from lethal
  // commander damage") — nothing else in the evaluation looks at the next
  // attack. Hand-tuned to that scenario (step 8); it values the bot's own on
  // the battlefield the same way. 1 since 2026-11-11 (it was 3): that
  // scenario passes at 0 now, and at 3 a fresh two-mana commander was worth
  // a Swords to Plowshares on its owner's third turn, though it only goes
  // back to the command zone to be cast again ("holds Swords from a two-mana
  // commander on its third turn", which fails at 2).
  commanderOnBoard: 1,
  // Lands toward the commander's colours: nothing else reads them, so a
  // permanent cast now beat the land line that casts the commander a round
  // sooner (kept game HK3Z2-1, 2026-11-27: Moldering Gym over Krosan Verge's
  // two lands, The First Sliver four turns late). Per mana value of the
  // commander; hand-set on that board, where the Room's permanent and
  // standing effect came to 5.4 and the commander's whole cost to 0.8 of
  // its 5.
  commanderReady: 2,
  comingBack: 1,
  // **Keep equal to `power`.** Not a free weight: `power` is the combat damage
  // a creature could deal, and one that can't attack deals none, so this
  // takes back exactly what `power` credits it. At zero, v2 enchanted its own
  // tapped Craw Wurm with Pacifism whenever the Wurm was the only legal
  // target — the Aura is a permanent for a card, and nothing the evaluation
  // counted was lost (the "does not pacify its own creature" scenario). The
  // same term is what makes pacifying an opponent's attacker worth its power.
  idlePower: 0.5,
  // Small, and counted for `EXTRA_TOKEN_CAP` tokens only (`features.ts`). It
  // was zero over a pile of any size, because any value made "pump, make
  // eighteen Treasures" a gain forever — how seed 50's bot farmed Treasures
  // off a dead player until the game timed out. The count is bounded now,
  // so a pile's worth stops at twelve tokens (2 for the first four, 2 more
  // for the next eight), and spending Treasures on nothing reads as a loss:
  // at zero, 31 of them spent on activations that did nothing scored the
  // same as keeping them. `untappedMana` stays 0: that mana untaps.
  extraTokens: 0.25,
  // The lever `bot:fit-scenarios` found for "kills the creature attacking
  // it, not the leader's", breaking no other scenario: a creature whose
  // controller swung at us last round counts its combat damage in full, as a
  // share of what we have left to lose (`features.ts`). The scenario flips at
  // about 0.66; 1.0 keeps a margin of ~2 without the removal-happy streak 1.5
  // showed in `bot:diff` (a Fireball on a Cat token over Phyrexian Arena).
  threat: 1,
  // The reserve a Counterspell in hand holds back for: the bot counters a
  // spell only when that's worth more than this. At 3 it lets a Signet (0.9),
  // a Divination (1.85) and a Cultivate (2.35) through, and counters a
  // Grizzly Bears (4.6), a four-player Rhystic Study (7.4), a Craw
  // Wurm (10.9) and a wrath of its own board (26.8) — "saves Counterspell for
  // a threat", which no weight on the old terms could fix without also
  // stopping the bot casting its rocks and draw spells. Since 2026-10-04 the
  // feature is scaled by the opponents' average hand over three cards, up to
  // double (`answerHandScale`), so this is the reserve at three cards each:
  // nothing into empty hands, 6 into full grips, where a Bears goes by.
  answers: 3,
  // A Treasure, Clue or Food: one use, then gone — about a mana, which
  // `effect-worth.ts` prices at a quarter of a card. Counted in
  // `otherPermanents` (2) before 2026-10-02, a Treasure was worth as much as
  // the Sol Ring it could pay for, and v2 wouldn't trade one for the other.
  resourceTokens: 0.5,
  // A creature token a round at 2, about half the token itself: the engine
  // has to survive and, for an attack trigger, attack. At 0 (before
  // 2026-10-03) Hero of Bladehold was priced as a 3/4 — the deck autopsies
  // found the token decks' engines cast far less by v2 than by v1, and
  // removal went at a vanilla 4/4 over the Hero ("removal takes the token
  // engine").
  tokenEngines: 2,
  // On turns 1 and 2 a removal spell is worth holding for what comes later
  // (the user's ask, 2026-10-04). Between the two scenarios that pin it:
  // killing a Wall of Reverence then scores 6 ("holds Swords to Plowshares
  // for more than a wall") and a ramped Craw Wurm 8 ("kills a Craw Wurm
  // ramped out on turn two"), so 7 holds the first and fires at the second,
  // each by a point. In full through round 2, fading to nothing by round 6
  // since 2026-11-11 (it stopped dead at round 3: `features.ts`); in full
  // through each player's own third turn since 2026-12-19, and counted by
  // their turns and not the round (`turnsBegun`).
  earlyRemoval: 7,
  // Per mana a turn, on top of `nonlandMana`, in full through round 2 and gone
  // by round 6 (the user's ask, 2026-10-04: kill acceleration early, not
  // later). At 0 the bot Disenchanted a Warhammer as readily as a turn-two Sol
  // Ring and held Swords from a turn-one Llanowar Elves (`earlyRemoval`);
  // the Elves needs more than 4.2 ("kills an early Llanowar Elves"), and 6
  // clears it by 1.8. Mid-game it's 0, so "later, destroys the Warhammer in
  // use over a Sol Ring" stands as it did.
  earlyMana: 6,
  // A 1/1 token is worth less than its flat body, and life above 30 is worth
  // less than life below it (the user's call, 2026-10-04) — the two together,
  // since one without the other has no room: at a flat 0.5 a point, six life
  // at 35 cost 3, more than Deadly Dispute pays for a token (about 2.5), so
  // no token value both refused the chump and made the trade. With life
  // above 30 at 0.2 a point, tokens between 1.3 ("sacrifices a 1/1 token to
  // Deadly Dispute") and about 1.6 ("takes a commander's first small hit at
  // 35 rather than chump") are right; 1.4 clears Dispute by 0.13 and
  // Skullclamp by 1.3.
  smallTokens: 1.4,
  lifeSurplus: 0.3,
  // Cards a round a permanent has been seen to be worth past its printed
  // draw rate — draws off it, and damage to opponents at a card per 4 — in
  // turns already over (the user's ask, 2026-10-06: count what a creature
  // has done, so removal finds the proven engine). Below `drawEngines`' 4,
  // as evidence is less sure than what a card says it does. "removal takes
  // the creature that has been drawing cards" flips at 2.5; 3 clears it and
  // breaks nothing in the gate.
  trackRecord: 3,
  // `hand`'s own weight: the feature is in cards. The audit's Q2.
  handQuality: 2,
  // `drawEngines`' weight: the feature is already in cards a round. The
  // audit's Q4: at 0 a Smothering Tithe was a blank permanent.
  valueEngines: 4,
  // The feature is already in points, the gap to a vanilla creature of the
  // same mana value. At 0 a four-mana enchantment the engine terms don't
  // price scored 4 beside a 4/4's 9, so v2 cast every creature in hand
  // first and left Smothering Tithe, Ghostly Prison and Parallel Lives
  // there (the upgraded decks' card-usage report, 2026-11-11).
  standingEffects: 1,
  // As `handQuality`: a known top card is the hand card it will be, less
  // what it is delayed (`LIBRARY_TOP_SHARE`). At 0 Sylvan Library's free
  // look scored as declining it, and a scry's answers tied (2026-11-24).
  libraryTop: 2,
  // Two kills' worth for a win that waits only on the next upkeep: it ends
  // the game for every opponent, and they have a round to answer it. At 0
  // Test of Endurance at 60 life was cast after a board wipe and a Signet
  // (`scripts/probes/alt-wins.mjs`). An opponent's counts against them the
  // same, so it is the permanent to answer.
  winAhead: 40,
  // `hand` prices three lands returned to hand as three cards, so Kilo's
  // seat paid Soratami Mirror-Mage's cost down to no lands
  // (`docs/bot-misplays.md`). Half of what `hand` gives back is enough since a
  // bounce stopped being scored as a kill (`comingBack`).
  landsReturned: -1,
  // Off. Below 15 a point of life is 1.5 and a card about 2, so K'rrik's seat
  // paid Vilis from 26 life to 2 for cards and died to the next ping
  // (`docs/bot-misplays.md`, 2026-12-14). Judged at 2 on nine pods' own
  // turns: two decisions differ, both worse (a seat at 5 life kept Infernal
  // Grasp's 2 life and died to its target).
  lifeBrink: 0,
  // The feature is already in points: on eight lands with ten power out it
  // comes to 7.7, half of what one measured: an extra turn was worth 12 points
  // of win chance where a land was worth 5 (381 positions played out both
  // ways, 2026-12-16, `docs/plans/bot-card-census.md`). At 0 none was ever
  // taken.
  extraTurns: 1.5,
  // `hand`'s own weight, the feature being in cards.
  cardsInReach: 2,
  // A turn's mana is most of what a turn is worth: at a fifth more than the
  // `extraTurns` feature gives each mana, Pact of Negation costs three points
  // once five lands are out, and stops what is worth more than that.
  owedMana: 0.6,
  opponent: 1,
  // Per opponent eliminated, at full strength from round 10 and a quarter of
  // it in round 1 (`eliminationShare`). Before it a kill scored nothing, or
  // less than nothing when the weakest player went (`scoreOutcome`), and the
  // bot passed up a wall for Towering Titan's lethal trample — the gate's two
  // Titan scenarios, the bystander one flipping between 8 and 12.
  eliminations: 20,
  // Counted against the *average* of the trailing opponents, so at four
  // players each one's board weighs a quarter of the leader's here. At 0.25
  // (an eighth) the bot held its removal while a trailing player's creature
  // was the only one on the table ("kills a trailing player's threat when the
  // leader has none"); "removal takes the leader's threat first" keeps the
  // leader first. Hand-tuned (step 8); what's still missing is a term for the
  // threat to *us* — BACKLOG, "Removal only for the leader".
  otherOpponents: 0.5,
  trade: 0.5,
  opposingCommander: 0,
  opposingTokenEngines: 0,
  crackbackParanoia: 0.5,
  crackbackMargin: 2,
  crackbackGrowth: 0.5,
  crackbackKillShot: 1,
};

/**
 * Force the one inequality the feature set can't express on its own: **a land
 * in hand is never worth more than a land on the battlefield.**
 *
 * Playing a land moves a card from hand to the battlefield, so it scores
 * `lands - hand` (or `extraLands - hand` past the cap). Below zero the bot
 * stops developing, which is the catatonic failure this whole evaluation was
 * designed around; *at* zero it is just as bad, because the priority search
 * scores passing first and skips ties, so an exactly-even land drop is
 * declined. Three of the first four hand-set vectors had `extraLands` exactly
 * equal to `hand`, and only survived because a basic land happens to add
 * `untappedMana` too — luck, not design.
 *
 * The root cause is that `hand` prices every card the same, so a land in hand
 * is credited like a bomb. Splitting lands out of `hand` would be the deeper
 * fix; until then this guarantees the sign, for hand-written vectors and
 * fitted ones alike, rather than leaving each to get it right.
 *
 * `LAND_DROP_MARGIN` keeps it a strict gain rather than a tie.
 */
export const LAND_DROP_MARGIN = 1.25;

export function normalizeWeights(weights: EvalWeights): EvalWeights {
  const floor = weights.hand * LAND_DROP_MARGIN;
  if (weights.lands >= floor && weights.extraLands >= floor) return weights;
  return {
    ...weights,
    lands: Math.max(weights.lands, floor),
    extraLands: Math.max(weights.extraLands, floor),
  };
}

/** A decisive result dwarfs every positional term, so a lethal line always
 * beats a merely good one. */
const WIN = 1e6;

/** Whether `score` is a game won on turn `turn`, the turn being searched:
 * nothing a search has left to score comes to more (`outcomeOf`), and the
 * first answer found keeps its ties, so the search is over. It used to go
 * on: 80 other plays at half a second each, on a board where the first had
 * won (2026-12-15, a sixth of all the bots' searching over 16 long games). */
export function wonThisTurn(score: number, turn: number): boolean {
  return score >= WIN - turn;
}

/** A drawn game (rule 104.4a) is better than losing and worse than winning —
 * and an even position scores zero, since the score is relative. */
const DRAW = 0;

/** Someone who has already lost contributes nothing an opponent needs to fear. */
const DEAD = -1e4;

/** What a seat that will have lost by its next draw step counts for beside
 * its board: below any seat that lives, and above one already out. Its board
 * still counts, so that where every line is lost the bot digs for a way out
 * and doesn't sit on a tie. */
const DOOMED = DEAD / 2;

/** A living seat's own score is as it reads down to here... */
const LIVING_AS_READ = DOOMED / 2;

/**
 * ... and below it closes in on `DOOMED` without getting there, so that any
 * board we live on beats being out of the game, whatever stands on the other
 * side, and a worse one still scores worse. The threat of a 10,004-power Jumbo
 * Cactuar at 17 life came to 11,797, more than being dead costs, and a seat
 * that could have chumped it died (kept game NWKWH-1 turn 27, 2026-12-28).
 */
const living = (score: number): number =>
  score >= LIVING_AS_READ ? score : LIVING_AS_READ + (DOOMED - LIVING_AS_READ) * (1 - LIVING_AS_READ / score);

/** The weighted sum of one player's features, signs folded in — the only place
 * an `EvalWeights` and a `PlayerFeatures` meet. */
export function scoreFeatures(features: PlayerFeatures, weights: EvalWeights): number {
  let total = 0;
  for (const key of FEATURE_KEYS) total += weights[key] * featureSign(key) * features[key];
  return total;
}

/**
 * One state, read once and scorable under any weight vector: the game's result
 * if it's over, otherwise every live player's features. `evaluateState` is
 * `scoreOutcome` of this, so a caller that scores the same state many times
 * over — `bot:fit-scenarios`, trying weight vectors against the states a
 * search reached — runs exactly the arithmetic the bot does.
 */
export interface EvalOutcome {
  /** The score whatever the weights: a win, a loss or a draw. */
  readonly decided?: number;
  /** `null` once `me` has lost in a game that goes on without them. */
  readonly mine: PlayerFeatures | null;
  /** Set where `me` is still in the game and loses it by their next draw
   * step as things stand (`next-upkeep.ts`), or an opponent wins it by then
   * (`theyWinFirst`). */
  readonly doomed?: true;
  /** Weights `me`'s deck scores its own features with instead of the shared
   * ones (`deck-bias.ts`): Teval's graveyard is worth more to Teval. */
  readonly ownWeights?: Readonly<Partial<EvalWeights>>;
  /** Weights `me`'s deck scores its opponents' features with instead of the
   * shared ones: their libraries, to a deck that mills them away. */
  readonly theirWeights?: Readonly<Partial<EvalWeights>>;
  /** Points added to `mine` whatever the weights: what `me`'s deck's own
   * named cards are worth to it where they lie (`deck-bias.ts`'s
   * `cardWorth`). Absent for a deck with none. */
  readonly ownCards?: number;
  /** Every opponent still in the game. */
  readonly theirs: readonly PlayerFeatures[];
  /** Opponents who have lost, and the round — what `eliminations` scores. */
  readonly eliminated?: number;
  /** Opponents who lost this turn or the one before: counted at 0 in the
   * average of the other opponents (`scoreOutcome`), rather than leaving it. */
  readonly fallen?: number;
  readonly round?: number;
  /** Who each of `theirs` is, in the same order. */
  readonly players?: readonly PlayerId[];
  /** Set on the outcome of an **interaction** — a counterspell, removal or
   * a wipe (`interaction.ts`) — by {@link aimedOutcome}: beside each of
   * `theirs`, that opponent's features had we passed instead, for those the
   * action was aimed at (`null` for the rest). See {@link scoreOutcome}. */
  readonly hit?: readonly (PlayerFeatures | null)[];
  /** Beside `hit`: the players it was aimed at whom it put out of the game,
   * as they would have stood had we passed. */
  readonly killed?: readonly PlayerFeatures[];
  /** Beside `hit`: a permanent of ours paid for it (`EvalWeights.trade`). */
  readonly traded?: true;
}

/**
 * `state` with what is phased out only for now back on the battlefield, or
 * `null` when nothing is: a permanent phases in as its controller untaps (rule
 * 502.1), and a rollout ends before that, in some other player's turn. Read as
 * the rules have it there (702.26d, it doesn't exist), Teferi's Protection lost
 * us the board a wipe was about to, and our lands with it, and was never cast
 * unless the wipe came from the player right before us (the card census,
 * 2026-12-16); and phasing an opponent's creature out was as good as killing
 * it. Not one that stays out while something else lasts (Oubliette, The
 * Phasing of Zhalfir): that one is gone.
 */
function withPhasedBackIn(state: GameState): GameState | null {
  const out = phasedOutIds(state);
  if (out.length === 0) return null;
  const stays = (id: ObjectId | undefined): boolean => {
    const status = id === undefined ? undefined : state.objects[id]?.phasedOut;
    return status !== undefined && (status.until !== undefined || status.held !== undefined || stays(status.with));
  };
  const back = out.filter((id) => state.objects[id] !== undefined && !stays(id));
  if (back.length === 0) return null;
  const objects: Record<ObjectId, GameObject> = { ...state.objects };
  for (const id of back) objects[id] = { ...objects[id], zone: "battlefield", phasedOut: undefined };
  const { shared } = state.zones;
  const staying = new Set(back);
  return {
    ...state,
    objects,
    phasedOut: out.filter((id) => !staying.has(id)),
    zones: { ...state.zones, shared: { ...shared, battlefield: [...shared.battlefield, ...back] } },
  };
}

export function outcomeOf(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  landCap: number,
): EvalOutcome {
  const whole = state.result.over ? null : withPhasedBackIn(state);
  // Another board than the one the cache region around this may be over.
  if (whole !== null) return suspendComputedCache(() => outcomeOf(whole, registry, me, landCap));
  if (state.result.over) {
    // A win is worth a hair more the sooner it comes, and a loss a hair less
    // the later: a rollout past this turn (a deep `Horizon`) otherwise scores
    // killing Bob now the same as killing him next turn, and picks either.
    // Every rollout to the end of the turn ends on the same turn, so it
    // changes nothing there.
    const turn = state.turn.number;
    const decided = state.result.winner === null ? DRAW : state.result.winner === me ? WIN - turn : turn - WIN;
    return { decided, mine: null, theirs: [] };
  }
  const eliminated = state.turnOrder.filter((player) => player !== me && state.players[player].hasLost).length;
  const fallen = state.turnOrder.filter(
    (player) => player !== me && state.players[player].hasLost && (state.players[player].lostOnTurn ?? -Infinity) >= state.turn.number - 1,
  ).length;
  const round = roundOf(state);
  const own = state.players[me];
  const mine =
    own === undefined || own.hasLost ? null : playerFeatures(state, registry, me, true, landCap);
  const players = state.turnOrder.filter((player) => player !== me && !state.players[player].hasLost);
  const theirs = players.map((player) => playerFeatures(state, registry, player, false, landCap));
  const doomed =
    mine !== null &&
    (losesByNextUpkeep(state, registry, me) ||
      losesToNextDraw(state, registry, me) ||
      (theirs.some(({ winAhead }) => winAhead >= 1) && theyWinFirst(state, registry, me)));
  const bias = deckBias(state, me);
  const base: EvalOutcome = { mine, theirs, eliminated, round, players, ...(fallen > 0 ? { fallen } : {}), ...(doomed ? { doomed } : {}) };
  const ownCards = mine === null ? 0 : (bias === null ? 0 : ownCardWorth(state, me)) + comboWorth(state, registry, me);
  if (bias === null && ownCards === 0) return base;
  const ownWeights = bias?.ownWeights;
  return {
    ...base,
    ...(ownWeights === undefined ? {} : { ownWeights }),
    ...(bias?.theirWeights === undefined ? {} : { theirWeights: bias.theirWeights }),
    ...(ownCards === 0 ? {} : { ownCards }),
  };
}

/**
 * `after`, the outcome of an interaction, marked with whom it was aimed at
 * (`"all"` for a wipe) and how each of them stood in `passed`, the outcome
 * of passing instead, and whether a permanent of ours paid for it (`traded`).
 * Unchanged when either game is over, or nobody aimed at is in both.
 */
export function aimedOutcome(
  after: EvalOutcome,
  passed: EvalOutcome,
  aimed: readonly PlayerId[] | "all",
  traded = false,
): EvalOutcome {
  if (after.decided !== undefined || passed.decided !== undefined) return after;
  const players = after.players;
  const before = passed.players;
  if (players === undefined || before === undefined) return after;
  let any = false;
  const hit = players.map((player) => {
    if (aimed !== "all" && !aimed.includes(player)) return null;
    const at = before.indexOf(player);
    const features = at < 0 ? undefined : passed.theirs[at];
    if (features === undefined) return null;
    any = true;
    return features;
  });
  // Whom it put out of the game, as they would have stood.
  const killed = before.flatMap((player, i) => {
    if (players.includes(player) || (aimed !== "all" && !aimed.includes(player))) return [];
    const features = passed.theirs[i];
    return features === undefined ? [] : [features];
  });
  if (!any && killed.length === 0) return after;
  return { ...after, ...(any ? { hit } : {}), ...(killed.length > 0 ? { killed } : {}), ...(traded ? { traded } : {}) };
}

const withOwn = new WeakMap<EvalWeights, WeakMap<object, EvalWeights>>();

/** The most a trade's gain is marked down by ({@link EvalWeights.trade}), in
 * points: three small creatures for a Consecrated Sphinx or a Blightsteel
 * Colossus is still a trade to make. */
const TRADE_MOST = 6;

/** The share of `eliminations` an opponent eliminated in round 1 earns; it
 * rises in a line to all of it at `ELIMINATION_FULL_ROUND`. */
const ELIMINATION_FLOOR = 0.25;
const ELIMINATION_FULL_ROUND = 10;

/** How much of `eliminations` a kill is worth in `round`. */
export function eliminationShare(round: number): number {
  const grown = Math.min(1, Math.max(0, round) / ELIMINATION_FULL_ROUND);
  return ELIMINATION_FLOOR + (1 - ELIMINATION_FLOOR) * grown;
}

/**
 * What the kill that leaves one opponent counts as, in kills. An even seat's
 * chance goes from a quarter to a third by the first of three, and from a
 * third to a half by the second. Measured (`bot:price`, 442 positions of
 * average-deck games, 2026-12-22): the weakest of three opponents out is worth
 * 3 ± 3 points of win chance, the weakest of two 17 ± 9, beside 14 ± 8 for
 * twelve 2/2s; and the evaluation gave 34, 42 and 72 of its own. With two
 * opponents left a bot made twelve Cats where Overrun killed one of them (kept
 * game 8G96K-3 turn 37).
 */
const LEAVES_ONE = 2.5;

/** `weights` with a deck's own-feature weights laid over them, made once per
 * pair. */
function ownWeightsOf(weights: EvalWeights, own: Readonly<Partial<EvalWeights>> | undefined): EvalWeights {
  if (own === undefined) return weights;
  let byOwn = withOwn.get(weights);
  if (byOwn === undefined) {
    byOwn = new WeakMap();
    withOwn.set(weights, byOwn);
  }
  let found = byOwn.get(own);
  if (found === undefined) {
    found = { ...weights, ...own };
    byOwn.set(own, found);
  }
  return found;
}

/**
 * Score an {@link EvalOutcome} from `me`'s seat: my position, minus my
 * strongest opponent's, minus a smaller share of the average of everyone else
 * still in the game, plus `eliminations` for each opponent already out, and
 * more for the one whose going left a single opponent (`LEAVES_ONE`). My
 * position is scored with my deck's own weights, if it has any
 * (`deck-bias.ts`); everyone else's with the shared ones.
 *
 * Only the strongest opponent used to count, which made a four-player bot
 * indifferent to everyone but the leader — happy to feed the second-best
 * player a whole board as long as the leader stayed put.
 *
 * Without `eliminations` a kill was worth nothing at best: removing one of
 * several opponents alike left the strongest and the average where they
 * were, and removing the weakest *raised* the average, so finishing a
 * trailing player read as a loss (`docs/bot-misplays.md`, 2026-10-08, "a
 * kill through Towering Titan's trample passed up"). Averaging over the
 * seats the game started with fixed that too, but also halved the second
 * opponent's weight in every three-player endgame (a decision-diff), so the
 * bonus carries it alone.
 *
 * **An interaction is scored on the player it hits** (the bot audit's Q4).
 * By standings, a permanent of anyone but the leader counts at
 * `otherOpponents` over the players averaged, a quarter at four players,
 * so Rhystic Study was countered from the leader and let through from
 * anyone else, though it pays its controller the same either way. For a
 * counterspell, removal or a wipe (`outcome.hit`), the opponent it was aimed
 * at who is left furthest below where a pass would have left them is put
 * back at that pass's score among the standings, and what they lost is
 * subtracted at `opponent` in full: the answer is worth what it took from
 * the player it was spent on, and everything else that changed is weighed as
 * ever. Only for those actions: a softened leader for every move lost its
 * bench (`docs/plans/deck-autopsies.md`), and a wipe counts one board in
 * full, not three. Where a permanent of ours paid for it, `trade` of it, or
 * `TRADE_MOST` less.
 */
export function scoreOutcome(outcome: EvalOutcome, weights: EvalWeights): number {
  if (outcome.decided !== undefined) return outcome.decided;
  const mine =
    outcome.mine === null
      ? DEAD
      : living(scoreFeatures(outcome.mine, ownWeightsOf(weights, outcome.ownWeights)) + (outcome.ownCards ?? 0)) +
        (outcome.doomed === true ? DOOMED : 0);
  const against = ownWeightsOf(weights, outcome.theirWeights);
  const theirs = outcome.theirs.map((f) => scoreFeatures(f, against));
  let taken = 0;
  if (outcome.hit !== undefined) {
    let at = -1;
    let stood = 0;
    outcome.hit.forEach((before, i) => {
      if (before === null || theirs[i] === undefined) return;
      const was = scoreFeatures(before, against);
      if (was - theirs[i] > taken) {
        taken = was - theirs[i];
        at = i;
        stood = was;
      }
    });
    if (at >= 0) theirs[at] = stood;
  }
  theirs.sort((a, b) => b - a);
  const kills =
    outcome.eliminated !== undefined && outcome.eliminated > 0
      ? weights.eliminations *
        eliminationShare(outcome.round ?? ELIMINATION_FULL_ROUND) *
        (outcome.eliminated + (theirs.length === 1 ? LEAVES_ONE - 1 : 0))
      : 0;
  if (theirs.length === 0) return mine + kills;
  // One it put out of the game lost all they had, `eliminations` beside it.
  // With the bonus alone, Flame Wave went at a player's two Craw Wurms and
  // not at the player it and the attack behind it killed (a probe,
  // 2026-12-17). A kill the attack makes without it is in the pass too, and
  // earns the action nothing.
  const finished = (outcome.killed ?? []).reduce((most, before) => Math.max(most, scoreFeatures(before, against)), 0);
  const lessTraded = outcome.traded === true && theirs.length > 1 ? Math.min(TRADE_MOST, taken * (1 - weights.trade)) : 0;
  const hit = weights.opponent * Math.max(taken - lessTraded, finished);

  const [strongest, ...rest] = theirs;
  // An opponent put out this turn (or the last, a rollout run on into the
  // next) stays in the average at 0 rather than leaving it: gone, the
  // weakest player raised the average of the rest, and a line that killed
  // her scored below one that left her on 2 life (a kept game, 25ATN,
  // 2026-11-28: Captain America's Shield equipped to Nick Fury, not to
  // Captain America, whose attack would have finished Breya). Every line of
  // one decision reads the same players as fallen but the one it kills.
  const seats = rest.length + (outcome.fallen ?? 0);
  const others = seats > 0 ? rest.reduce((a, b) => a + b, 0) / seats : 0;
  return mine - weights.opponent * strongest - weights.otherOpponents * others + kills + hit;
}

/** `me`'s opponents still in the game and what each one's position scores by
 * itself, the best first: who is winning, as `me` can see it. */
export function opponentsByScore(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  weights: EvalWeights = DEFAULT_WEIGHTS,
): readonly { readonly player: PlayerId; readonly score: number }[] {
  const { theirs, players, theirWeights } = outcomeOf(state, registry, me, weights.landCap);
  const against = ownWeightsOf(weights, theirWeights);
  return (players ?? [])
    .map((player, i) => ({ player, score: scoreFeatures(theirs[i], against) }))
    .sort((a, b) => b.score - a.score);
}

/** Score `state` from `me`'s seat — see {@link scoreOutcome}. */
export function evaluateState(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  weights: EvalWeights = DEFAULT_WEIGHTS,
): number {
  return scoreOutcome(outcomeOf(state, registry, me, weights.landCap), weights);
}
