/**
 * Replacement effects — rule 614 / 616. A replacement watches for a particular
 * event and modifies (or cancels) it *before* it happens, rather than reacting
 * after like a triggered ability.
 *
 * Modeled as an optional `replacement` field on a `StaticAbility` (rule 614.1 —
 * a replacement is a kind of static ability), applied by `game.ts`.
 *
 * **Phase 1a** covered only `enters-battlefield` *self*-replacements. **Phase 1b**
 * adds the first *external* replacements — a permanent replacing an event that
 * happens elsewhere:
 *   - `would-create-token` — a token *multiplier* (Doubling Season, Parallel
 *     Lives): "twice that many are created instead".
 *   - `would-add-counter` — a counter *multiplier* (Doubling Season): "twice
 *     that many counters are put on instead".
 *   - `would-be-put-into-graveyard` — graveyard hate (Rest in Peace): "exile it
 *     instead".
 * Fog-style one-shot combat-damage prevention is a turn-scoped `GameState` flag,
 * not a static (rule 614 calls it a replacement, but there's no permanent to
 * hang it on). See ROADMAP.md Phase 1.
 *
 * **Phase 11 EG-6** adds `would-draw` (Notion Thief) and an optional
 * `CardFilter` on `would-be-put-into-graveyard` (Anafenza). One-shot
 * damage-prevention shields (Healing Salve) live on `GameState.preventionShields`
 * rather than here (no permanent to hang them on, like Fog). Still not modeled:
 * multi-replacement ordering, damage *redirection* to a third object (Harm's Way).
 *
 * `others-enter-battlefield` is the external form of the enters-battlefield
 * replacement: how *other* permanents enter (Giada's extra counters, Thalia's
 * "enter tapped", The Wandering Minstrel's "enter untapped").
 */

import type { Keyword, StaticCondition } from "./cards/define.js";
import type { BeholdSpec, EffectAmount, EffectSpec } from "./effects.js";
import type { KeywordAbilityName, ResolvedPatch } from "./characteristics-patch.js";
import type { CardFilter } from "./filter.js";
import type { CardType } from "./cards.js";
import type { ObjectId } from "./primitives.js";

/**
 * A change to an event's amount, the one spelling of "that many plus one",
 * "twice that much", "half that many": the event still happens, changed
 * (rule 614.1a). Amounts are read as the event would happen, from the
 * replacement's source. See `docs/plans/need-key-themes.md`, theme 9.
 *
 * Several on one event are ordered by the affected player (rule 616.1), each
 * event working out the order best for them.
 */
export interface AmountChange {
  /** "Twice that many" (2), "three times that many" (3). */
  readonly times?: number;
  /** "That many plus 1"; negative is "minus 1" (Vizier of Remedies), never
   * below none. An amount that reads the board, and so could be negative,
   * adds nothing while it's 0 or less ("plus X, where X is Hawkeye's power"). */
  readonly plus?: EffectAmount;
  /** "Half that many, rounded down". */
  readonly half?: "up" | "down";
  /** Raised to this, never lowered ("…deals damage equal to ~'s power
   * instead", Ojer Axonil). */
  readonly atLeast?: EffectAmount;
  /** Lowered to this, never raised ("… it deals 2 damage to you instead",
   * Forethought Amulet). */
  readonly atMost?: EffectAmount;
  /** Exactly this ("it deals 2 damage", Equal Treatment; "draw two cards
   * instead"). */
  readonly set?: EffectAmount;
}

/**
 * The event becomes this effect, and never happens (rules 614.1a, 614.6): no
 * event, journal entry or trigger for what was replaced, only for what
 * happened. Run by the replacement's controller, reading the event as `"x"`
 * ("that much"), `"trigger-object"` ("that card", the damage's source) and
 * `"trigger-recipient"` / `"trigger-player"` (who it would have happened to).
 * A decision in it suspends what's left of the event (rule 614.11a for
 * draws). It mustn't repeat its own event after a decision: `ModifiedEvent`'s
 * `also` is for the event still happening.
 */
export interface ReplacedByEffect {
  readonly effect: EffectSpec;
  /** The option's words where a player chooses among replacements, after the
   * source's name; left out, "<name>'s replacement". */
  readonly text?: string;
}

/** The event happens, changed. `also` is done first, beside it: "instead that
 * damage is dealt, but all other damage already dealt to him is healed"
 * (Wolverine, Fierce Fighter), "instead you draw two cards and you lose 1
 * life" (Blood Scrivener). */
export interface ModifiedEvent {
  readonly modify: AmountChange;
  readonly also?: EffectSpec;
}

/** What a replacement does, wherever the event can take it. */
export type Instead = ReplacedByEffect | ModifiedEvent;

/** A single replacement clause on a `StaticAbility`, or kept by a resolved
 * `replacement-effect`. Discriminated by `event`. */
export type ReplacementSpec =
  | TurnBeginReplacement
  | EntersBattlefieldReplacement
  | OthersEnterReplacement
  | TokenMultiplierReplacement
  | CounterMultiplierReplacement
  | GraveyardExileReplacement
  | CounterExileReplacement
  | DiscardToLibraryReplacement
  | DrawRedirectReplacement
  | DamageMultiplierReplacement
  | MillMultiplierReplacement
  | LifeGainReplacement
  | LifeLossReplacement
  | LifePaymentReplacement
  | ProliferateReplacement
  | ExploreReplacement
  | SpellCopyReplacement
  | LoseGameReplacement
  | PlaneswalkReplacement
  | ScryReplacement
  | LearnReplacement
  | CoinFlipReplacement
  | DiceRollReplacement
  | VillainousChoiceReplacement
  | DestroyReplacement
  | UntapStepReplacement;

/**
 * "If this creature would untap during your untap step, remove a +1/+1
 * counter from it instead. If you do, untap it" (Bewitching Leechcraft's
 * granted ability: `filter: { isSource: true }`, `ifRemovedUntap`); "if a
 * permanent with a wind counter on it would untap during its controller's
 * untap step, remove all wind counters from it instead" (Freyalise's Winds:
 * `amount: "all"`). A permanent matching `filter` (from this permanent's
 * controller's side) untapping in its controller's untap step (rule 502.3)
 * has `instead.removeCounter` counters taken off it by this permanent's
 * controller, and doesn't untap (rule 614.6) — unless `ifRemovedUntap` and at
 * least one came off, when the untap still happens, and the replacements that
 * haven't applied yet may apply to it, a stun counter's among them (rule
 * 616.1f). Where two would apply, its controller chooses which goes first
 * (616.1). Applied by `Game.untapInOwnUntapStep`.
 *
 * With `addCounter` instead: "if a creature you control would untap during
 * your untap step, put two +1/+1 counters on it instead" (Edge of Malacol,
 * a plane — read from the command zone too, rule 901.7): it doesn't untap,
 * and gets the counters, put by this one's controller.
 */
export interface UntapStepReplacement {
  readonly event: "would-untap-in-untap-step";
  readonly filter: CardFilter;
  readonly instead:
    | {
        readonly removeCounter: string;
        readonly amount: number | "all";
        /** "If you do, untap it." */
        readonly ifRemovedUntap?: true;
      }
    | { readonly addCounter: string; readonly amount: number };
}

/**
 * "If another creature you control with a +1/+1 counter on it **would be
 * destroyed**, instead remove all +1/+1 counters from it and all damage
 * already dealt to it is healed" (Dr. McCoy, Surly Surgeon): a permanent
 * matching `filter` (from this permanent's controller's side) isn't
 * destroyed (rule 614.6), by an effect or by a state-based action's lethal
 * damage or deathtouch (704.5g-h), and `instead.effect` happens to it,
 * `0` its target slot, run by this permanent's controller. Beside its
 * regeneration, shield counter or umbra armor, its controller chooses which
 * applies (rule 616.1, `Game.destructionReplacements`). Applied by
 * `Game.destroyReplacedInstead`.
 */
export interface DestroyReplacement {
  readonly event: "would-be-destroyed";
  readonly filter: CardFilter;
  readonly instead: { readonly effect: EffectSpec };
}

/**
 * "If an opponent would face a villainous choice, they face that choice an
 * additional time" (The Valeyard): one instruction to face a villainous
 * choice (an `each-player-may` marked `villainous`) becomes that many more,
 * the whole choose-then-perform process done again for that player, one at a
 * time (rule 701.55c). `instead.modify.plus` is how many more; several
 * sources each add theirs (614.5). `who` is the chooser, from this
 * permanent's controller's side. Read by `Game.villainousChoiceTimes`.
 */
export interface VillainousChoiceReplacement {
  readonly event: "would-face-villainous-choice";
  readonly who: "you" | "opponent" | "any-player";
  readonly instead: ModifiedEvent;
}

/**
 * "If you would flip a coin, instead flip two coins and ignore one" (Krark's
 * Thumb: `ignore: true`, the flipper choosing which when they differ, rule
 * 706.6's way); "the first time you flip one or more coins each turn, those
 * coins come up heads and you win those flips" (Edgar: `comesUp`, `wins`,
 * `firstEachTurn`, rule 705.3: no flip is made). `Game.flipCoinOutcomes`.
 */
export interface CoinFlipReplacement {
  readonly event: "would-flip-coin";
  readonly who: "you" | "opponent" | "any-player";
  readonly ignore?: true;
  readonly comesUp?: "heads" | "tails";
  readonly wins?: true;
  readonly firstEachTurn?: true;
}

/**
 * "If you would roll one or more dice, instead roll that many dice plus one
 * and ignore the lowest roll" (Wyll, Barbarian Class): `instead: { modify:
 * { plus: 1 } }`, `ignoreLowest`. Each source adds its own die and ignores
 * its own lowest (rule 614.5), so the dice kept are as many as were called
 * for. `Game.rollDice`.
 */
export interface DiceRollReplacement {
  readonly event: "would-roll-dice";
  readonly who: "you" | "opponent" | "any-player";
  readonly instead: ModifiedEvent;
  readonly ignoreLowest?: true;
  /** "If you would roll one or more **planar dice**, instead roll that many
   * planar dice plus one and ignore one" (Ichor Elixir, with `ignoreChosen`):
   * the planar die's rolls alone (rule 901.3a), the special action's and an
   * effect's. Without this, "one or more dice" are planar ones too, but for
   * `ignoreLowest`, which compares numbers (706.7, 901.9d —
   * `Game.rollPlanarDie`). */
  readonly planar?: true;
  /** "…and **you** choose one of those rolls to ignore" (Bamboozling
   * Beeble's resolved one, `next` and `players` a target): this
   * replacement's controller chooses one die of the roll to ignore once the
   * dice are thrown, after any `ignoreLowest` (the same dice can be kept
   * either way), and before a reroll or a shift is asked (706.2a-b). What's
   * ignored never happened (rule 706.6). All the dice alike, nobody chooses.
   * `"roller"`: "instead **they** roll that many dice plus one and ignore one
   * of the results" (Probability Flux) — whoever is rolling chooses. */
  readonly ignoreChosen?: true | "roller";
}

/**
 * "If you would lose the game, instead exile The Golden Throne and your life
 * total becomes 1": the game isn't lost, and what it became is what happens
 * (rules 104.3, 614.1a, 614.6). Asked for every way of losing but conceding
 * (104.3a); applied inside the state-based-action check (704.5a), so the next
 * pass of it sees the changed life total. `Game.loseGame`.
 */
export interface LoseGameReplacement {
  readonly event: "would-lose-game";
  readonly who: "you" | "opponent" | "any-player";
  readonly instead: ReplacedByEffect;
}

/**
 * "If a player would planeswalk as a result of rolling the planar die, chaos
 * ensues instead" (Fixed Point in Time, `who: "any-player"`): the player who
 * would planeswalk doesn't (rule 614.6) — no plane is turned, nothing that
 * lasts until a player planeswalks ends, nothing triggers — and
 * `instead.effect` happens. `byPlanarDie`: only the planeswalking ability's
 * (rules 901.8, 901.9c), not a phenomenon's state-based action (312.7) or an
 * instruction to planeswalk. Someone who couldn't planeswalk anyway (701.31a)
 * has nothing to replace (614.7). `Game.planeswalk`.
 *
 * `{ lookAtTop: 2 }`: "instead **look at the top two cards of your planar
 * deck, put one on the bottom of your planar deck and the other on top, then
 * planeswalk**" (Susan Foreman): the planeswalker, who alone sees the two,
 * picks (`choose-modes`, `awaiting.planarLook`), then the planeswalk goes on,
 * this one having applied to it (614.5).
 */
export interface PlaneswalkReplacement {
  readonly event: "would-planeswalk";
  readonly who: "you" | "opponent" | "any-player";
  readonly byPlanarDie?: true;
  readonly instead: ReplacedByEffect | { readonly lookAtTop: 2 };
}

/**
 * "If you would scry a number of cards, scry that many cards plus one
 * instead" (Kenessos, Priest of Thassa); "… draw that many cards instead"
 * (Eligeth, Crossroads Augur, the effect with `"x"`): one instruction to
 * scry, rule 701.22. A surveil isn't a scry. `Game.beginScry`.
 */
export interface ScryReplacement {
  readonly event: "would-scry";
  readonly who: "you" | "opponent" | "any-player";
  readonly instead: Instead;
}

/**
 * "As long as this card is in your graveyard, if you would learn, you may
 * instead return this card to the battlefield" (Retriever Phoenix, with the
 * static's `fromGraveyard`): one instruction to learn (rule 701.48a — the
 * `sequence` `learn()` writes, marked `learn`) made by this card's owner
 * (its controller, on the battlefield) is replaced by `instead`'s effect,
 * run with this card as its source (rule 614.6). `optional`: "you may" —
 * learning is offered beside it. Where several apply, the learner chooses
 * one (rule 616.1), and the learn it replaced is gone, so one Phoenix
 * returns per learn. Applied by the `learn` sequence through
 * `ResolutionContext.learnReplacements`.
 */
export interface LearnReplacement {
  readonly event: "would-learn";
  readonly optional?: true;
  /** What the learner is offered for it ("Return Retriever Phoenix to the
   * battlefield"); the card's name and the ability's text otherwise. */
  readonly offer?: string;
  readonly instead: ReplacedByEffect;
}

/** Whether an `instead` is the event replaced by an effect. */
export function insteadEffect(instead: Instead | object | string | undefined): ReplacedByEffect | undefined {
  return typeof instead === "object" && instead !== null && "effect" in instead ? (instead as ReplacedByEffect) : undefined;
}

/** The amount change in an `instead`, if it has one. */
export function insteadModify(instead: Instead | object | string | undefined): AmountChange | undefined {
  return typeof instead === "object" && instead !== null && "modify" in instead ? (instead as ModifiedEvent).modify : undefined;
}

/**
 * "If you would copy a spell one or more times, instead copy it that many
 * times plus an additional time. You may choose new targets for the additional
 * copy" (Twinning Staff, rule 614.1a): one instruction to copy, however many
 * copies it makes, makes `additional` more under this permanent's controller,
 * with whatever exceptions and gains the instruction gave its copies. An
 * instruction that copies nothing makes none. Several each add theirs (the
 * ruling). Only spells: an ability's copy, and a copy of a card, are neither.
 * Applied by `Game.withSpellCopyEvent`.
 */
export interface SpellCopyReplacement {
  readonly event: "would-copy-spell";
  readonly instead: ModifiedEvent;
}

/**
 * "If you would proliferate, proliferate twice instead" (Tekuthal, Inquiry
 * Dominus): this permanent's controller proliferates `times` times rather than
 * once, each its own choice over the board as the last one left it and its own
 * "whenever you proliferate" (rule 701.34). Several multiply, each applying to
 * what the others made of it (rule 614.5). Applied by `Game.beginProliferate`.
 */
export interface ProliferateReplacement {
  readonly event: "would-proliferate";
  readonly instead: ModifiedEvent;
}

/**
 * "If a creature you control would explore, instead it explores, then it
 * explores again" (Topography Tracker): one instruction for a permanent
 * matching `filter` (from this permanent's controller's side, as it last
 * existed if it has left — rule 701.44c) to explore becomes `times` whole
 * explorations one after another (rule 701.44a), each with its own reveal,
 * its own choice and its own "whenever a creature explores" (701.44b). The
 * replacement applies once to each instruction and not to the explorations it
 * makes (rule 614.5), so several multiply. `also` is done first, by this
 * permanent's controller: "if a creature you control would explore, instead
 * you scry 1, then that creature explores" (Twists and Turns) is `{ modify:
 * {}, also: { kind: "scry", amount: 1 } }`, and two of them scry twice (its
 * ruling). Applied by the `explore` effect through `Game.exploreReplacements`.
 */
export interface ExploreReplacement {
  readonly event: "would-explore";
  readonly filter: CardFilter;
  readonly instead: ModifiedEvent;
}

/**
 * "If this land would enter, sacrifice a Swamp instead. If you do, put this
 * land onto the battlefield. If you don't, put it into its owner's graveyard"
 * (Lake of the Dead), "… you may discard a land card instead" (Mox Diamond):
 * what its controller does as it's about to enter, however it's entering
 * (rule 614.12 — asked by `Game.askEnterChoice`, before it moves), which
 * decides whether it enters at all. One that doesn't never entered: no enters
 * trigger sees it, and it goes to its owner's graveyard from wherever it was.
 * A copy of it does this too, as what it's becoming; a token copy, which is
 * never asked an "as this enters" choice, doesn't (`docs/engine-gaps.md`).
 */
export interface EnterInstead {
  /**
   * The permanents the entering permanent's controller sacrifices, matching
   * this from their side — never itself, nor one entering at the same time. A
   * `count` of them, chosen, as much as possible (rule 609.3: all that are
   * there, if fewer); "If you do" needs the whole number, so Lotus Vale with
   * one untapped land still loses it and goes to the graveyard. `"all"` is
   * every one, as one event, and it enters whatever there was: Sheltered
   * Valley's "instead sacrifice each other permanent named Sheltered Valley
   * you control, then put this land onto the battlefield", Overlaid Terrain's
   * "As this enchantment enters, sacrifice all lands you control". Neither
   * has an "if you don't".
   */
  readonly sacrifice?: { readonly filter: CardFilter; readonly count: number | "all" };
  /** "You **may** discard a land card instead" (Mox Diamond): one card from
   * its controller's hand matching this; choosing none is declining. */
  readonly discard?: { readonly filter: CardFilter };
  /** "If this creature would enter and it wasn't cast or no mana was spent to
   * cast it, **exile it instead**" (Primeval Spawn, `{ manaSpent: { op: "gte",
   * n: 1 } }`): nothing to choose. It enters if it matches this as it's about
   * to, and otherwise goes to exile from wherever it was. A token copy is never
   * cast, so none is made (`Game.createTokenCopy`, rule 111.7). */
  readonly exileUnless?: CardFilter;
}

/**
 * "As this enters, exile … from your graveyard" (Living Lore), "As this
 * creature enters, you may return a nonland permanent you control to its
 * owner's hand" (Rescuer Sphinx): something its controller does as it's about
 * to enter, part of the replacement (rule 614.1c), so nobody can respond, and
 * chosen before it moves (rule 614.12). What it enters with is `counters`'
 * `"done-as-enters"`: how many cards this exiled or returned.
 */
export interface AsEntersAction {
  /**
   * Cards exiled from a graveyard, and so linked to the permanent for its stint
   * on the battlefield (rule 607.2a): its "the exiled card" and "cards exiled
   * with it" (`exiled-with-source`, `exiledWith`). Never itself, nor a card
   * entering with it.
   */
  readonly exile?: {
    readonly filter: CardFilter;
    /** `"x"` is the {X} it was cast with (0 otherwise), `"any"` any number. */
    readonly count: number | "x" | "any";
    /** "**Up to** X creature cards" (Mimeoplasm, Revered One). */
    readonly upTo?: true;
    /** "From **a** graveyard" (Dermotaxi); its controller's by default. */
    readonly anyGraveyard?: true;
    /** "If you can't, put this creature into its owner's graveyard instead of
     * onto the battlefield" (Frankenstein's Monster): with fewer than `count`
     * there, nothing is exiled and it doesn't enter. */
    readonly orToGraveyard?: true;
    /** "For each creature card exiled this way, this creature enters with a
     * +2/+0, +1/+1, or +0/+2 counter on it" (Frankenstein's Monster): its
     * controller picks one of these kinds for each. */
    readonly counterForEach?: readonly string[];
  };
  /** "You may return [filter] you control to its owner's hand": up to one,
   * already on the battlefield under its controller. */
  readonly returnPermanent?: { readonly filter: CardFilter };
  /** "You may put two cards your opponents own from exile into their owners'
   * graveyards. If you do …" (Ulamog's Despoiler): that many or none, chosen
   * with the `choose-from-zone` popup a `putFromExile` cost uses. It counts as
   * done even when a replacement keeps a card in exile (its 2015-08-25 ruling). */
  readonly putFromExile?: number;
  /**
   * "As this enters, discard any number of creature cards" (Indominus Rex,
   * Alpha): cards matching `filter` from its controller's hand, none to all,
   * chosen and discarded as it's about to enter (rule 614.12) — a discard like
   * any other (madness, "whenever you discard"). What it enters with is how
   * many (`"done-as-enters"`), and with `keywordCounters`, "It enters with a
   * flying counter on it if a card discarded this way has flying. The same is
   * true for …": one counter of each listed keyword some discarded card has,
   * and of each variant of one (rule 702.1c — "hexproof from black"), one each
   * however many have it (its 2025 ruling; rule 122.1b).
   */
  readonly discard?: { readonly filter: CardFilter; readonly keywordCounters?: readonly Keyword[] };
  /** "As this enchantment enters, discard your hand" (Heightened Awareness):
   * the whole hand, nothing chosen, discarded as part of the replacement
   * before it enters (rule 614.1c). How many is `"done-as-enters"`. */
  readonly discardHand?: true;
  /**
   * "As this creature enters, you may reveal any number of other artifact
   * cards from your hand" (Arsenal Thresher): cards matching `filter` from its
   * controller's hand — never itself — chosen and revealed as it's about to
   * enter (rules 614.12, 701.20a), none to all, or none to `upTo` ("you may
   * reveal **a** Dragon card", Dragon's Disciple: `upTo: 1`). They stay in the
   * hand. How many is `"done-as-enters"`; the counters' `ifDone` reads
   * whether any was. Asked as a `choose-from-zone` with the `"reveal"`
   * destination, amplify's. Entering some way that never asks (a token copy),
   * none was revealed.
   */
  readonly reveal?: { readonly filter: CardFilter; readonly upTo?: number };
  /**
   * "As Sin enters, remove all counters from **any number of** artifacts,
   * creatures, and enchantments" (Sin, Unending Cataclysm): its controller
   * chooses, as it's about to enter (rule 614.12), any number of the
   * permanents already on the battlefield matching `filter` (anyone's — read
   * from their side; never itself, nor one entering with it) that have a
   * counter, and every counter of every kind comes off each one chosen, then
   * and there (rule 614.1c: part of the replacement, so nothing can respond).
   * A token stack's tokens are chosen one at a time. How many counters came
   * off is `"done-as-enters"` ("X is twice the number of counters removed
   * this way" is its `eachDone: 2`). Thief of Blood's "from all permanents",
   * with nothing to choose, is `removeAllCountersFrom`.
   */
  readonly removeCounters?: { readonly filter: CardFilter };
  /**
   * "As this creature enters, turn all other nontoken creatures face down"
   * (Ixidron): as it's about to enter (rule 614.12), every permanent already
   * on the battlefield matching `filter` — anyone's, read from its
   * controller's side; never itself, nor one entering with it (the ruling) —
   * is turned face down (rule 708.2a: a 2/2 with no name, text, subtypes or
   * mana cost, its counters and the effects on it staying). Nothing is
   * chosen, and there is never a moment it's on the battlefield with them
   * face up, so a "whenever another creature enters" ability sees a face-down
   * 2/2 arrive (the ruling). One already face down stays as it is (708.2b).
   * How many were turned is `"done-as-enters"`.
   */
  readonly turnFaceDown?: CardFilter;
  /**
   * "As this creature enters, **mill three cards for each time it was
   * kicked**" (Urborg Lhurgoyf, `{ product: [3, { timesKicked: "source" }]
   * }`): its controller mills that many as it's about to enter (rule 614.12),
   * part of the replacement (614.1c), so nobody can respond and a
   * characteristic-defining ability reading the graveyard sees the milled
   * cards as it enters (the ruling). The amount is read as an "enters with"
   * count is (`enteringCounterAmount`); how many were milled is
   * `"done-as-enters"`. Nothing is chosen.
   */
  readonly mill?: EffectAmount;
  /**
   * "As this enchantment enters, **you lose life equal to your life total**"
   * (Lich): its controller, the player it's entering under, loses that much
   * as it's about to enter (rule 614.12), part of the replacement (614.1c),
   * so nobody can respond — the amount read as an "enters with" count is
   * (`enteringCounterAmount`, `{ lifeTotal: "you" }`). Nothing for an amount
   * of 0 or less (rule 107.1b: no negative life loss). How
   * much was lost is `"done-as-enters"`.
   */
  readonly loseLife?: EffectAmount;
  /**
   * "As this artifact enters, **pay any amount of life**" (Phyrexian
   * Processor): its controller chooses how much as it's about to enter (rule
   * 614.12, a `choose-number` from 0) and pays it then (614.1c) — no more than
   * their life total, and only 0 if they can't pay life (rules 119.4, 119.4b).
   * How much is `"done-as-enters"`, and kept on the permanent for its stint as
   * the number it chose (`GameObject.chosenOnEnter`, read as `{ chosenNumber:
   * true }`: "the life paid as this artifact entered"). Entering some way that
   * never asks (a token copy), it paid 0.
   *
   * `{ atMost }` caps it besides (Nameless Race: "the amount you pay can't be
   * more than the total number of white nontoken permanents your opponents
   * control plus …"), the amount read as it's about to enter, as an "enters
   * with" count is (`enteringCounterAmount`).
   */
  readonly payLife?: "any" | { readonly atMost: EffectAmount };
}

/** As the source permanent enters the battlefield (rule 614.1c). A self-
 * replacement — printed on the card, applies only to it. */
export interface EntersBattlefieldReplacement {
  readonly event: "enters-battlefield";
  /** See {@link EnterInstead}. */
  readonly instead?: EnterInstead;
  /** See {@link AsEntersAction}. */
  readonly asEnters?: AsEntersAction;
  /** It enters tapped (every "enters the battlefield tapped" land / creature). */
  readonly tapped?: boolean;
  /** It enters tapped *unless* this condition holds when it enters — the
   * "check land" cycle (Rootbound Crag: "enters tapped unless you control a
   * Mountain or a Forest"), and the count-based version (Cinder Glade: "unless
   * you control two or more basic lands"). Evaluated once, as it enters. */
  readonly tappedUnless?: StaticCondition;
  /**
   * It enters tapped unless its controller reveals a card with one of these
   * subtypes from their hand — the Shadows over Innistrad "reveal land" cycle
   * (Port Town: "As this land enters, you may reveal a Plains or Island card
   * from your hand. If you don't, this land enters tapped").
   *
   * Distinct from `tappedUnless`, which is a `StaticCondition` over the
   * *battlefield*; this one reads the hand, which no `StaticCondition` can.
   *
   * The "you **may** reveal" is a `reveal-for-untapped` decision, asked
   * before it moves (`Game.askEnterChoice`). Entering some way that never
   * asks (a token copy), it reveals whenever it can.
   */
  readonly tappedUnlessRevealFromHand?: readonly string[];
  /**
   * It enters tapped unless its controller beholds (rule 701.4a) — reveals a
   * matching card from their hand or chooses a matching permanent they
   * control: Theorist's Sanctum's "As this land enters, you may behold a
   * Jace. If you don't, this land enters tapped." The "you may" is a
   * `choose-from-zone` with the awaiting's `behold` set (none chosen is
   * declining), asked before it moves (`Game.askEnterChoice`, rule 614.12),
   * and the land itself is never a candidate. Entering some way that never
   * asks (a token copy), it beholds whenever it can.
   */
  readonly tappedUnlessBehold?: BeholdSpec;
  /** With both `tappedUnless` and `tappedUnlessRevealFromHand`: either one
   * spares it — Temple of the Dragon Queen's "enters tapped unless you
   * revealed a Dragon card this way **or** you control a Dragon". Without
   * it, each one it fails taps it. */
  readonly revealOrCondition?: true;
  /** If it ends up entering *untapped*, it deals this much damage to its
   * controller (Rockfall Vale: "When Rockfall Vale enters untapped, it deals
   * 1 damage to you"). */
  readonly painIfUntapped?: number;
  /** A "shock land": "as this land enters, you may pay 2 life. If you don't,
   * it enters tapped." Asked before it moves (rule 614.12a), as a
   * `pay-life-for-untapped` decision (`Game.askEnterChoice`). */
  readonly mayPayLife?: number;
  /**
   * "You **may have this land enter tapped. If you do**, you get two rad
   * counters" (Mariposa Military Base): its controller's choice as it's about
   * to enter (rule 614.1c), asked before it moves (`Game.askEnterChoice`,
   * rule 614.12) as a `choose-creature-type` over "Enter untapped" / "Enter
   * tapped" with the ability's text as the prompt. Chosen, this is an
   * "enters tapped" like any other — an "enters untapped" applied after it
   * (Spelunking, rule 616.1) still untaps it — and `then` happens as it
   * enters, for its controller: part of the replacement, not a trigger, so
   * nobody can respond. `then` must ask nothing. Entering some way that never
   * asks (a token copy), it isn't chosen.
   */
  readonly mayEnterTapped?: { readonly then?: EffectSpec };
  /** It enters with these counters already on it. `amount: "x"` reads the
   * `{X}` chosen when it was cast (Walking Ballista); `"times-kicked"` the
   * number of times its multikicker was paid (Everflowing Chalice's "a
   * charge counter on it for each time it was kicked" — rule 702.33c), 0
   * when it wasn't cast; `"web-slinging-mana-value"` the mana value of the
   * creature returned to pay its web-slinging cost, as that creature last
   * existed on the battlefield (rule 702.188a — Scarlet Spider, Ben
   * Reilly's "X is the mana value of the returned creature"), 0 when it
   * wasn't cast using web-slinging. `"removed-as-enters"` is the number of
   * counters its `removeAllCountersFrom` took off as it entered (Thief of
   * Blood's "a +1/+1 counter on it for each counter removed this way").
   * `"done-as-enters"` is how many cards its `asEnters` exiled or returned
   * (counters it removed, for `removeCounters`), times `eachDone`:
   * Mimeoplasm's "three +1/+1 counters on it for each creature card exiled
   * this way", Sin's "twice the number of counters removed this way". `"rolled-as-enters"` is the total its `rollAsEnters`
   * rolled (Neverwinter Hydra's "equal to the total of those results"). */
  readonly counters?: {
    readonly kind: string;
    readonly amount:
      | EffectAmount
      | "times-kicked"
      | "web-slinging-mana-value"
      | "removed-as-enters"
      | "done-as-enters"
      | "rolled-as-enters";
    readonly eachDone?: number;
    /** Only if its `asEnters` did something ("if you do") — or, with
     * `orIf`, if that condition holds as it enters, read as `tappedUnless`
     * is (what enters alongside it doesn't count, rule 614.12): Dragon's
     * Disciple's "if you do or if you control a Dragon, this creature enters
     * with a +1/+1 counter on it" is `{ orIf: { kind: "controls", filter: {
     * subtype: "Dragon" }, atLeast: 1 } }` beside `asEnters.reveal`. */
    readonly ifDone?: { readonly orIf?: StaticCondition };
  };
  /**
   * "As this creature enters, roll X d6" (Neverwinter Hydra): its controller
   * rolls `count` dice of `sides` sides as it enters (rules 614.1c, 706) —
   * part of the replacement, so nothing can respond between, though the roll
   * is a roll like any other (a `rolls-dice` trigger sees it, a "roll an
   * additional die" replacement changes it). `count: "x"` is the X it was
   * cast with (rule 107.3m); with no dice, nothing is rolled. The total is
   * `counters`' `"rolled-as-enters"`.
   */
  readonly rollAsEnters?: { readonly sides: number; readonly count: EffectAmount | "x" };
  /**
   * "As this creature enters, roll a six-sided die twice. Its base power
   * becomes the first result and its base toughness becomes the second
   * result" (Vedalken Squirrel-Whacker): two rolls of one die of `sides`
   * sides, one after the other as it enters (rule 614.1c; its ruling: a
   * reroll of the first comes before the second is rolled), each asked of
   * any shift (706.2a) before the next. It enters with its base power and
   * toughness set to them, a layer-7b effect from then (613.4b), which a
   * later one replaces.
   */
  readonly basePtFromRolls?: { readonly sides: number };
  /**
   * "As this enchantment enters, note your life total" (Sigarda's Splendor):
   * the number is read as it enters (rule 614.1c — part of the replacement,
   * so nothing can respond and nothing that stops enters triggers stops it)
   * and kept on the permanent for this stint as the number it chose
   * (`GameObject.chosenOnEnter`, read as `{ chosenNumber: true }`). A later
   * `note` effect replaces it: "the last noted life total".
   */
  readonly notes?: EffectAmount;
  /**
   * "**As Tibalt enters, you get an emblem with** …" (Tibalt, Cosmic
   * Impostor): an effect its controller does as it enters, with nothing to
   * choose — part of the replacement (rule 614.1c), so nothing can respond
   * and it isn't a triggered ability. Done once it's on the battlefield, as
   * the stint it's beginning: its `"source"` is this permanent.
   */
  readonly asEntersEffect?: EffectSpec;
  /**
   * "As this creature enters, remove all counters from all permanents"
   * (Thief of Blood): as it enters (rule 614.1c — part of the replacement, so
   * nothing can respond between), every counter of every kind comes off each
   * permanent already on the battlefield matching this filter, read from its
   * controller's side — never itself, nor anything entering with it (614.12).
   * A token stack loses them token by token, all at once. A player's counters
   * aren't a permanent's (its ruling: experience counters stay). How many came
   * off is `counters`' `"removed-as-enters"`.
   */
  readonly removeAllCountersFrom?: CardFilter;
  /**
   * Sunburst (rule 702.44a): it enters with a counter for each colour of mana
   * spent to cast it — +1/+1 counters if it's entering as a creature, ignoring
   * type-changing effects (so by its copiable types, layer 1: March of the
   * Machines doesn't make Engineered Explosives' counters +1/+1), charge
   * counters otherwise. None unless it's entering from the stack as a
   * resolving spell (702.44b: the colours spent are cleared by any other zone
   * change). The `sunburst()` helper. "Modular—Sunburst" is always +1/+1
   * (702.44c) and is `counters` with `{ colorsSpentOf: "source" }` instead.
   */
  readonly sunburst?: true;
  /** It enters transformed — a transforming DFC that says "enters the
   * battlefield transformed" unconditionally (rule 712.10 — ROADMAP Phase
   * 10b). Daybound's conditional "if it's night" is handled by the engine,
   * not this flag. */
  readonly transformed?: boolean;
  /** It enters prepared — "This creature enters prepared" (rule 722.3a): it
   * gains the designation as it enters, making its prepare spell's copy in
   * exile (`Game.becomePrepared`). */
  readonly prepared?: boolean;
}

/**
 * How *other* permanents enter (rule 614.1c) — the external counterpart of
 * {@link EntersBattlefieldReplacement}, applied by `Game.moveObject` and the
 * token minter to every permanent entering while this one is on the
 * battlefield:
 *   - "Each other Angel you control enters with an additional +1/+1 counter on
 *     it for each Angel you already control" (Giada, Font of Hope);
 *   - "Creatures and nonbasic lands your opponents control enter tapped"
 *     (Thalia, Heretic Cathar);
 *   - "Lands you control enter untapped" (The Wandering Minstrel, Spelunking).
 *
 * **Never applies to its own source**, "other" printed or not: a permanent's
 * ability that affects a general set of permanents doesn't modify how that
 * permanent itself enters (rule 614.12). Nor does it apply to anything
 * entering *at the same time* as its source, which isn't on the battlefield
 * yet (the Thalia / Minstrel / Metallic Mimic rulings) — the engine's
 * simultaneous-entry batch (`Game.withEnterBatch`) is what says so.
 */
export interface OthersEnterReplacement {
  readonly event: "others-enter-battlefield";
  /** Which entering permanents it applies to, matched against each one as it
   * would exist on the battlefield (rule 614.12) — its computed types, and the
   * player it's entering under — from this permanent's controller's
   * perspective: `controlledBy: "you"` is "you control", `"opponent"` is
   * "your opponents control". */
  readonly filter: CardFilter;
  /** It enters tapped, whatever would otherwise untap it on the way in: a
   * land that "enters tapped unless …" enters tapped even when the condition
   * holds (the Thalia, Heretic Cathar ruling). */
  readonly tapped?: boolean;
  /**
   * It enters untapped — beating every "enters tapped", its own ("this land
   * enters tapped"), another permanent's (`tapped` above) and an effect's
   * ("put it onto the battlefield tapped"). Rule 616.1 lets the entering
   * permanent's controller order the replacements, so they can always apply
   * this one last, and the card only reaches permanents its controller
   * controls; a shock land isn't offered its life payment at all (the
   * Wandering Minstrel and Spelunking rulings).
   */
  readonly untapped?: boolean;
  /**
   * It enters **attacking** (rule 508.4) — Kira Nerys, Firebrand's "if a
   * creature you control would enter while you control an attacking
   * creature, instead it enters tapped and attacking" (with `tapped` and
   * the static's `condition`). Its controller chooses what it attacks
   * (`Game.putIntoAttack`'s `"choose"`); outside combat, or a creature that
   * isn't the attacking player's, it only enters (506.3a-c). Never declared,
   * it never "attacked" (508.3a).
   */
  readonly attacking?: true;
  /**
   * It enters with this many additional counters of `kind`. `amount` is read
   * as it enters, from this permanent's perspective (so `countOf` counts what
   * *its* controller controls), and **never counts the permanent entering, or
   * anything entering alongside it** — Giada's "for each Angel you already
   * control". `"trigger-object"` in an amount names the entering permanent.
   * A `would-add-counter` multiplier (Doubling Season) applies on top, as it
   * does to any enters-with-counters.
   */
  readonly counters?: { readonly kind: string; readonly amount: EffectAmount };
  /**
   * It enters with one counter of **each kind on this permanent** as it
   * enters — Blue, Loyal Raptor's "for each kind of counter on Blue, Loyal
   * Raptor, each other Dinosaur you control enters with a counter of that kind
   * on it". Read then, so nothing when this permanent has none, and nothing
   * for a permanent entering alongside it (the ruling; this one isn't on the
   * battlefield yet). On a static only. A `would-add-counter` multiplier
   * applies as to any enters-with-counters.
   */
  readonly counterKindsOfSource?: true;
  /** It enters **as** this too — Master Biomancer's "and as a Mutant in
   * addition to its other types" (`{ addSubtypes: ["Mutant"] }`): a lasting
   * effect on the permanent it becomes (rule 611.2c), in its layer, in place
   * as it enters (614.12), so a trigger that sees it arrive sees a Mutant. It
   * doesn't end when this permanent leaves. */
  readonly enterAs?: ResolvedPatch;
  /**
   * It enters **as a copy** of this (rule 707.9 — a copy effect applied as it
   * enters, 614.1c): `"source"` is this permanent (Essence of the Wild's
   * "Creatures you control enter as a copy of Essence of the Wild"),
   * `"enchanted"` what this Aura enchants (Infinite Reflection), and
   * `{ target: n }` a resolved replacement's target slot `n` (Mystic
   * Reflection's "the next time one or more creatures or planeswalkers enter
   * this turn, they enter as copies of the chosen creature" — a
   * `replacement-effect` with `next: true`, spent on everything entering in
   * that one event). It copies the copiable values as they are as it
   * enters, or as the copied permanent last existed on the battlefield if
   * it has left (the Mystic Reflection rulings). Applied before the entering
   * permanent's own replacements and "as this enters" choices, which are
   * then the copied card's (control, then copy, then the rest — its
   * ruling): a Clone entering this way asks nothing. Where several would
   * make it a copy of different things, the player it enters under orders
   * them (rule 616.1, a `replacement-order`) and the last applied wins.
   * Read by `Game.enterAsCopyAsked`.
   */
  readonly asCopyOf?: "source" | "enchanted" | { readonly target: number };
  /**
   * It doesn't enter: it's exiled instead (rule 614.6 — the event never
   * happens). Containment Priest's "if a nontoken creature would enter and it
   * wasn't cast, exile it instead" is `filter: { type: "creature", token:
   * false, cast: false }`. The filter is judged as the permanent would exist
   * on the battlefield (rule 614.12): the player it enters under, face down if
   * it enters so (a manifested card is exiled), a copy it enters as, and its
   * entry — `cast` is whether it's a spell that was cast resolving onto the
   * battlefield, so a card put there from the stack by an effect wasn't cast,
   * and a noncreature card an effect makes a creature there is exiled while a
   * God entering as a noncreature isn't (the rulings). One already in exile
   * stays where it is. Where the entering permanent has "as this enters"
   * actions of its own (Sin's counters, a devour's sacrifice), its controller
   * orders the two (rule 616.1e, `Game.exileInsteadOrderAsked`): this one
   * first, and none of them happen.
   */
  readonly exileInstead?: true;
  /**
   * It doesn't enter: its owner shuffles it into their library instead (rule
   * 614.6; 701.24a). Don't Blink's "until end of turn, if one or more
   * creatures would enter from exile or after being cast from exile, their
   * owners shuffle them into their libraries instead" is a resolved one,
   * `filter: { type: "creature", anyOf: [{ enteredFrom: "exile" }, {
   * castFrom: "exile" }] }` — judged as `exileInstead`'s is, as it would
   * exist on the battlefield with the entry its move would record, and
   * ordered against the entrant's own "as this enters" actions the same way
   * (`Game.exileInsteadOrderAsked`). A token is put there and ceases to
   * exist (rule 111.7).
   */
  readonly shuffleInstead?: true;
  /**
   * It enters under **your** control instead (rule 614.1a) — Gather
   * Specimens' "if a creature would enter the battlefield under an opponent's
   * control this turn, it enters under your control instead", `filter: {
   * type: "creature", controlledBy: "opponent" }` judged under the player it
   * would enter under. A resolved one (`replacement-effect`), read by
   * `Game.enteringUnder` for every way a permanent enters — a spell
   * resolving, an effect putting it there, a token being created — before
   * any other replacement on how it enters (its ruling), each once (rule
   * 614.5). A token's owner is still the player who created it (rule 111.2);
   * a card's the card's (110.2): a control effect keeps it with you.
   */
  readonly underYou?: true;
  /**
   * "…that player **instead puts that land onto the battlefield then**
   * sacrifices a land of their choice" (Land Equilibrium — rule 614.1a): it
   * enters as it would, and then, as part of the same event, before anyone
   * could tap it for mana (the ruling), `effect` runs as this permanent's
   * effect, `"trigger-player"` the player who put it there and
   * `"trigger-object"` the permanent; a sacrifice it orders is chosen and made
   * right then, before the rest of a resolution putting it there reads the
   * board (rule 614.6). Read for a card put onto the battlefield
   * — played (rule 305.1) or by an effect, however it enters and under whose
   * control (the ruling) — not a token being created.
   */
  readonly thenPutter?: EffectSpec;
  /**
   * Who must be putting it there, from this permanent's controller's side:
   * the player playing the land, else the controller of the spell or ability
   * resolving. `controlsAtLeastAsMany`: "an opponent **who controls at least
   * as many lands as you do**", counted as it would enter (Land Equilibrium).
   */
  readonly putBy?: { readonly who: "opponent"; readonly controlsAtLeastAsMany?: CardFilter };
}

/** "If one or more tokens would be created under your control, twice that many
 * are created instead" (Doubling Season, Parallel Lives, Anointed Procession).
 * Applies to tokens whose controller is this permanent's controller. Multiple
 * such replacements multiply (order-independent).
 *
 * `creatureTokensInstead` is Divine Visitation's "if one or more **creature**
 * tokens would be created under your control, that many 4/4 white Angel
 * creature tokens with flying and vigilance are created instead": the token
 * made instead, by name. Only a token that would be created a creature —
 * not one an effect makes a creature as it enters (the ruling). Its
 * characteristics replace the old token's entirely, copy exceptions and an
 * X/X's size included; everything else the effect said — tapped,
 * attacking, "it gains haste", sacrificed or exiled later, counters put on
 * it — still happens (the ruling). In either order with a multiplier, the
 * result is the same. */
export interface TokenMultiplierReplacement {
  readonly event: "would-create-token";
  /** "Twice that many are created instead": `{ modify: { times: 2 } }`. */
  readonly instead?: ModifiedEvent;
  /** "If one or more tokens would be created", with no "under your control"
   * (Primal Vigor): whoever would control them (its ruling). */
  readonly anyController?: true;
  readonly creatureTokensInstead?: string;
  /**
   * "If one or more tokens would be created under your control, **those
   * tokens plus that many** 1/1 green Squirrel creature tokens are created
   * instead" (Chatterfang, Squirrel General): this many more of the named
   * token as well, of any kind of token (the ruling). They have none of
   * the other tokens' own abilities or values, but everything else the
   * effect says — tapped, attacking, "they gain haste", exiled at end of
   * combat — applies to them too (the ruling). Each one counts every token
   * of the event before it, its own included only once (rule 614.5); with
   * a multiplier the order is the controller's (616.1) and comes out the
   * same, and before Divine Visitation, which makes Squirrels Angels too —
   * the order that gives the most. With `ofTokens`, that many of the tokens
   * it names: Bilbo, Fellow Conspirator's "if you would create a Food token,
   * instead create a Food token and a Treasure token" is `ofTokens: {
   * subtypesAnyOf: ["Food"] }`, `plusTokens: "Treasure Token"` — a Treasure
   * for each Food, and two Bilbos two for each (its rulings).
   */
  readonly plusTokens?: string;
  /**
   * "Those tokens **plus an additional** Food token" (Tippy-Toe, Xorn,
   * Stridehangar Automaton): one more of the named token, however many the
   * event makes, with what the effect does to the tokens and none of what
   * they are (Chatterfang's rulings). One opportunity per event (rule 614.5):
   * a Treasure and a Clue made by one instruction (a `sequence`'s
   * `simultaneous`) get one Food between them. With a doubler its controller
   * orders them (rule 616.1), and the order taken makes the most: the extra
   * one is doubled too (`token-replacements.ts`).
   */
  readonly plusOneToken?: string;
  /**
   * Draconic Visitor's "if one or more artifact tokens would be created under
   * your control, that many 5/5 red Dragons are created instead", and Fisher's
   * Talent's "if you would create a Fish token, create a Shark instead":
   * `creatureTokensInstead` for the tokens `ofTokens` names, and what's said
   * there about what's kept holds here too.
   */
  readonly tokensInstead?: string;
  /**
   * Academy Manufactor's "if you would create a Clue, Food, or Treasure
   * token, instead create one of each": each token `ofTokens` names becomes
   * one of each of these. One opportunity at the event, over every such
   * token in it, so two of them make three of each of a Treasure.
   */
  readonly oneOfEach?: readonly string[];
  /**
   * "The first time you would create one or more tokens each turn, you may
   * instead create that many tokens that are copies of enchanted permanent"
   * (Moonlit Meditation): the event becomes this effect, with `"x"` the number
   * of tokens, and never happens. With `firstEachTurn`, only the player's
   * first token event of the turn (from the journal, so one before this
   * arrived counts); `may` is asked of the creating player before the tokens
   * are made.
   */
  readonly becomes?: ReplacedByEffect;
  readonly firstEachTurn?: true;
  readonly may?: true;
  /**
   * Jinnie Fay's "if you would create one or more tokens, you may instead
   * create that many 2/2 green Cat creature tokens with haste or that many
   * 3/1 green Dog creature tokens with vigilance": the creating player is
   * asked, before the tokens are made, to keep them or take one of these
   * tokens; the one taken is a `tokensInstead` over every token of that one
   * event. Unlike `becomes`, the effect is still the one making them, so what
   * it says of its tokens besides what they are — tapped, attacking, "they
   * gain haste", exiled at end of combat — still holds (the ruling).
   */
  readonly mayTokensInsteadOneOf?: readonly { readonly token: string; readonly text: string }[];
  /**
   * "One or more **artifact** tokens": applies only when the event would make
   * a token of this kind, and so can start to when another replacement adds
   * one (rule 616.1). A token is what it would be created as, its definition
   * or a copy's copiable values, not what an effect makes it as it enters
   * (the Divine Visitation ruling). `plusOneToken` adds to the whole event;
   * `tokensInstead` and `oneOfEach` replace just the tokens it names, and
   * `multiplier` multiplies just them (Ojer Taq's "three times that many of
   * those tokens").
   */
  readonly ofTokens?: TokenKindFilter;
}

/** Which tokens a {@link TokenMultiplierReplacement} is about. */
export interface TokenKindFilter {
  readonly type?: CardType;
  /** "A Fish token", "a Clue, Food, or Treasure token". */
  readonly subtypesAnyOf?: readonly string[];
}

/** "If one or more counters would be put on a permanent you control, twice that
 * many are put on instead" (Doubling Season). Applies to a permanent whose
 * controller is this permanent's controller. `counterKind` narrows it to one
 * kind (e.g. only `"+1/+1"`); omit for any kind. Multiple such replacements
 * multiply. */
export interface CounterMultiplierReplacement {
  readonly event: "would-add-counter";
  /** `times`: "twice that many … instead" (Doubling Season). `plus`: "that
   * many plus one … instead" (Hardened Scales, Winding Constrictor), added
   * once to each placement of one or more counters, negative being "that many
   * minus one" (Vizier of Remedies' -1/-1 counters), never below none. With a
   * multiplier as well, the permanent's controller orders them (rule 616.1) —
   * the order that puts the most counters, or for -1/-1 counters the fewest
   * (`Game.counterTotal`). `half: "down"`: "half that many …, rounded down"
   * (Vorinclex, Monstrous Raider); rounding makes the order matter, so
   * `counterTotalInBestOrder` looks for it. */
  readonly instead: ModifiedEvent;
  /** "If **you** would put" or "if **an opponent** would put": it reads who is
   * putting them (Vorinclex's ruling cares deeply), and whoever controls the
   * permanent they go on. A counter put without a named player is put by the
   * effect's controller, or as a permanent enters by its controller (rule
   * 122.6, the ruling). Unset, the counters go on a permanent this permanent's
   * controller controls. */
  readonly whoPuts?: "you" | "opponent";
  /** "If one or more +1/+1 counters would be put on **a creature**" (Primal
   * Vigor): whoever controls it (its ruling). */
  readonly anyController?: true;
  /** "… or player" (Vorinclex, Innkeeper's Talent) or "or on yourself"
   * (Lae'zel, Vlaakith's Champion): counters put on players too, energy
   * included (rule 107.14). */
  readonly onPlayers?: "any" | "you";
  /** "If **an effect** would put one or more counters" (Doubling Season):
   * not counters put as a cost (Devoted Druid's -1/-1, Wall of Roots'
   * -0/-1), which every other wording ("if one or more counters would be
   * put") reaches too. */
  readonly byEffectOnly?: true;
  /** "…put on **another** creature you control" (Benevolent Hydra): never
   * this permanent itself. */
  readonly other?: true;
  /** "If **a modular triggered ability** would put one or more +1/+1
   * counters" (Zabaz, the Glimmerwasp): only counters put by a triggered
   * ability stamped `keywordOf` this keyword, as it resolves (rule 702.43a's
   * triggered half) — not a modular permanent's "enters with" counters, nor
   * any other effect's. */
  readonly byKeywordAbility?: KeywordAbilityName;
  readonly counterKind?: string;
  /** Narrows which of your permanents it applies to — Branching Evolution's
   * "on a **creature** you control" is `{ type: "creature" }`. Matched
   * against the permanent's computed characteristics as the counters are
   * put on it. Omit for any permanent you control. */
  readonly filter?: CardFilter;
}

/** What the `would-add-counter` replacements that reach one placement do, one
 * entry per replacement (a token stack of them is that many). */
export interface CounterReplacementSteps {
  readonly multipliers: readonly number[];
  readonly plus: readonly number[];
  readonly halved: number;
  /** "Instead you get one poison counter" (Melira, the Living Cure): exactly
   * this many, wherever it's ordered. */
  readonly sets?: readonly number[];
}

/** One replacement on a placement of counters, for its controller to order
 * (rule 616.1): `key` tells copies apart, `by` is the permanent making it. */
export interface CounterStep {
  readonly key: string;
  readonly by: ObjectId;
  readonly change: { readonly times?: number; readonly plus?: number; readonly half?: true; readonly set?: number };
  /** The replacement's `also`, done beside the placement it changes. */
  readonly also?: EffectSpec;
}

/** Counters of this kind are ones a player wants the fewest of. */
export function fewestCountersWanted(kind: string): boolean {
  return kind === "-1/-1" || kind === "poison" || kind === "rad";
}

/** `value` counters after this replacement. */
export function applyCounterStep(value: number, step: CounterStep): number {
  const { times, plus, half, set } = step.change;
  if (set !== undefined) return set;
  let out = value;
  if (plus !== undefined) out = Math.max(0, out + plus);
  if (times !== undefined) out *= times;
  if (half === true) out = Math.floor(out / 2);
  return out;
}

/** `value` counters after these, in this order; once none would be put,
 * nothing more applies ("one or more"). */
export function runCounterSteps(value: number, order: readonly CounterStep[]): number {
  return order.reduce((n, step) => (n <= 0 ? 0 : applyCounterStep(n, step)), value);
}

/** `steps` as `counterTotalInBestOrder` reads them. */
export function counterStepsTally(steps: readonly CounterStep[]): CounterReplacementSteps {
  return {
    multipliers: steps.flatMap((s) => (s.change.times !== undefined ? [s.change.times] : [])),
    plus: steps.flatMap((s) => (s.change.plus !== undefined ? [s.change.plus] : [])),
    halved: steps.filter((s) => s.change.half === true).length,
    sets: steps.flatMap((s) => (s.change.set !== undefined ? [s.change.set] : [])),
  };
}

/**
 * How many `kind` counters a placement of `amount` comes to under `steps`. The
 * permanent's controller or the player orders them (rule 616.1), and the order
 * taken is the one best for them, worked out rather than asked (the user's
 * call, 2026-10-14): the most counters, or the fewest of a kind nobody wants.
 * Once none would be put, nothing more applies ("one or more").
 */
export function counterTotalInBestOrder(kind: string, amount: number, steps: CounterReplacementSteps): number {
  const fewest = fewestCountersWanted(kind);
  const { multipliers, plus, halved } = steps;
  const sets = steps.sets ?? [];
  if (halved === 0 && sets.length === 0) {
    const mult = multipliers.reduce((all, m) => all * m, 1);
    const up = plus.filter((p) => p >= 0).reduce((all, p) => all + p, 0);
    const down = plus.filter((p) => p < 0).reduce((all, p) => all + p, 0);
    if (fewest) {
      const base = Math.max(0, amount + down);
      return base === 0 ? 0 : base * mult + up;
    }
    return Math.max(0, (amount + up) * mult + down);
  }
  // Halving rounds down, so no one order is best every time: 4 with two "plus
  // one"s and a halving is 3 adding first and 4 adding last. An exact number
  // ("instead you get one", Melira) is best last or first, so it's searched
  // too.
  const seen = new Map<string, number>();
  const best = (value: number, nextPlus: number, nextMultiplier: number, halvesLeft: number, nextSet: number): number => {
    if (value <= 0) return 0;
    if (nextPlus === plus.length && nextMultiplier === multipliers.length && halvesLeft === 0 && nextSet === sets.length) return value;
    const key = `${value}/${nextPlus}/${nextMultiplier}/${halvesLeft}/${nextSet}`;
    const known = seen.get(key);
    if (known !== undefined) return known;
    const options: number[] = [];
    if (nextPlus < plus.length) options.push(best(Math.max(0, value + plus[nextPlus]), nextPlus + 1, nextMultiplier, halvesLeft, nextSet));
    if (nextMultiplier < multipliers.length) {
      options.push(best(value * multipliers[nextMultiplier], nextPlus, nextMultiplier + 1, halvesLeft, nextSet));
    }
    if (halvesLeft > 0) options.push(best(Math.floor(value / 2), nextPlus, nextMultiplier, halvesLeft - 1, nextSet));
    if (nextSet < sets.length) options.push(best(sets[nextSet], nextPlus, nextMultiplier, halvesLeft, nextSet + 1));
    const result = fewest ? Math.min(...options) : Math.max(...options);
    seen.set(key, result);
    return result;
  };
  return best(amount, 0, 0, halved, 0);
}

/** "If a card would be put into a graveyard from anywhere, exile it instead"
 * (Rest in Peace, Leyline of the Void). An external replacement. Applies to
 * real cards only, not tokens (a token would just cease to exist either way).
 * `filter` (ROADMAP Phase 11 EG-6) narrows which cards it catches — omit for
 * "every card" (Rest in Peace); `{ type: "creature", ownedBy: "opponent" }`
 * for Anafenza-style graveyard hate. The filter is evaluated from the
 * replacement source's controller's perspective, against the card's *printed*
 * characteristics (it's off the battlefield by the time it would be put into a
 * graveyard) — except with `from: "battlefield"`, where it's still a
 * permanent and the filter reads its computed characteristics and current
 * controller.
 *
 * `from: "battlefield"` is the **dies-only** form (rule 700.4 — "dies" means
 * put into a graveyard from the battlefield): "If a nontoken creature an
 * opponent controls would die, exile it instead". It doesn't catch a card
 * discarded, milled, or countered, which the unqualified form does. Omit for
 * "from anywhere".
 *
 * Finality counters (rule 122 — "if a permanent with a finality counter on it
 * would be put into a graveyard from the battlefield, exile it instead") and
 * the per-object "if it would leave the battlefield, exile it instead of
 * putting it anywhere else" (`GameObject.exileIfItWouldLeave`) are the same
 * redirect, but belong to the moving object rather than to a static, so
 * they're applied by `moveObject` directly rather than through this spec. */
export interface GraveyardExileReplacement {
  readonly event: "would-be-put-into-graveyard";
  /** `"library-top"`, `"library-bottom"`, `"hand"`: "if this creature would
   * die, put it on top of its owner's library instead" (Gravebane Zombie), "…
   * on the bottom of its owner's library" (Nissa's Chosen), "return it to its
   * owner's hand instead" (Necromancer's Magemark). */
  readonly instead: "exile" | "library-top" | "library-bottom" | "hand";
  readonly filter?: CardFilter;
  readonly from?: "battlefield";
  /** "… **and it wasn't cycled**, exile it instead" (Abandoned Sarcophagus):
   * the discard that pays a cycling cost, any variant of it (rule 702.29a, e),
   * goes to the graveyard. */
  readonly notCycled?: true;
  /** "…instead exile it **with a void counter on it**" (Dauthi
   * Voidwalker): counters the card has in exile, put on as it arrives
   * there — not an effect putting counters, so a doubler doesn't touch
   * them. */
  readonly withCounters?: { readonly kind: string; readonly amount: number };
  /** Something this exile does beside it, run by this permanent's controller
   * once the card is in exile, once for each token of a stack. An instruction
   * of the replacement itself — "instead exile that card and create a 2/2 black
   * Zombie creature token" (Kalitas, Traitor of Ghet) — or `{ kind:
   * "reflexive-trigger" }` for "exile it instead. **When you do**, create …"
   * (Head of the Hunt, rule 603.12). Given up, as a void counter is, when the
   * moving object's controller picks another exile that could apply (rule
   * 616.1). With `self`, only beside `instead: "hand"`: "return it to its
   * owner's hand instead. Until that player's next turn, that player … can't
   * play it" (Firestorm Phoenix), run by the permanent's controller as it
   * died once the card is in the hand, `"source"` the card there (this stint
   * of it). Otherwise, in it, `"trigger-object"` is the exiled
   * permanent as it last existed on the battlefield (rule 608.2h) and
   * `"source"` this permanent in the stint it replaced from, so nothing
   * happens to it if it left meanwhile: Ravenous Slime's "and put a number of
   * +1/+1 counters equal to that creature's power on this creature". */
  readonly then?: EffectSpec;
  /** The card is exiled **with this permanent** (rule 607.2b —
   * `GameObject.exiledWith`), in the battlefield stint it has as the card
   * arrives, so a linked ability of it finds the card: The Darkness Crystal's
   * "put target creature card exiled with The Darkness Crystal onto the
   * battlefield", Valgavoth, Terror Eater's "you may play cards exiled with
   * Valgavoth". Like `then`, given up when the moving object's controller
   * picks another exile that could apply (rule 616.1). Not with `self`. */
  readonly linked?: true;
  /** On a resolved one: "return it to the battlefield under its owner's
   * control at the beginning of the next end step" (Cosmic Intervention), one
   * delayed triggered ability per permanent, a token gone for good. */
  readonly returnAtEndStep?: true;
  /** "If **this** would be put into a graveyard from anywhere, exile it
   * instead" — a disturb back face's (Hook-Haunt Drifter, rule 702.146):
   * the object's own ability, not an external one, so it catches only the
   * object it's on — tokens included — from whatever zone it has the
   * ability in (the battlefield, the stack). Being an ability of the face,
   * it goes wherever the face's text goes: a Clone of the face has it (rule
   * 707.2), and the face that lost its abilities doesn't. Applied by
   * `Game.moveObject` to the moving object, never by the external scan.
   * With `from: "battlefield"`, "if **this creature would die**, exile it
   * instead" (Wildwood Escort — rule 700.4): countered or discarded, it goes
   * to its graveyard. */
  readonly self?: true;
  /** "…, **you may** put it on top of its owner's library instead" (Pulmonic
   * Sliver's grant, "If this permanent would be put into a graveyard, …"): an
   * optional replacement, which the permanent's controller as it would move
   * ("you", rule 109.5 — the affected object's controller, 616.1) takes or
   * declines each time. With `self` and `from: "battlefield"` only: it's
   * read off the permanent's own statics, printed or granted
   * (`StaticAbility.grantsStatic` — "All Slivers have …"), and only a
   * permanent can wait on the battlefield for the answer. `Game.moveObject`
   * defers the move (`GameState.pendingOptionalGraveyardMoves`) and asks
   * each controller once for every permanent of theirs leaving in the same
   * event, as a `choose-from-zone` (`graveyardInstead`): which go to
   * `instead`, in what order (rule 401.4). Declined, it goes where it was
   * going — another replacement (Rest in Peace) still applies to that move
   * (rule 616.1). See `docs/plans/optional-graveyard-replacement.md`. */
  readonly optional?: true;
  /** "…, instead that card **is revealed** and put on the bottom of that
   * player's library" (Wheel of Sun and Moon): shown to every player as it
   * goes (rule 701.20a), from whatever zone — a card from a hand or a
   * library too. With `instead` `"library-top"` / `"library-bottom"` on
   * another permanent's replacement (not `self`), which without `from`
   * catches a card from anywhere: a discard, a mill (the card moves within
   * its library), a spell resolving or countered. Two or more put there in
   * one event are arranged by their owner (rule 401.4), asked as the event
   * ends (`GameState.pendingGraveyardOrders`' `zone`). */
  readonly reveal?: true;
}

/** A discarded card its owner may put on top of their library instead of anywhere
 * else: still a discard, to everything watching for one. `"effect"`: "if an effect
 * causes you to discard a card, discard it, but you may put it on top of your
 * library instead of into your graveyard" (Library of Leng: any spell's or
 * ability's, a cost's never, since a cost isn't an effect). `"opponent"`: "if a
 * spell or ability an opponent controls causes you to discard a card, you may
 * reveal that card and put it on top of your library instead of putting it anywhere
 * else" (Nephalia Academy, with `reveal`). Asked of the whole discard at once as
 * a `choose-from-zone`, which cards and in what order (rule 401.4); a card put
 * there escapes madness (rule 616.1, Nephalia Academy's ruling). Applied by
 * `Game.discardCards`. */
export interface DiscardToLibraryReplacement {
  readonly event: "would-discard";
  readonly causedBy: "effect" | "opponent";
  readonly reveal?: true;
}

/** "If a spell or ability you control would counter a spell, instead exile that
 * spell and you may play that card without paying its mana cost" (Guile). This
 * permanent's controller's `counter` effects, on a spell that could be countered
 * (one that can't wouldn't be, its ruling); never an ability. The spell was never
 * countered, so what a counterspell does "if countered this way" doesn't happen.
 * Applied by `Game.counterSpellByEffect`; the offer is the `counter` effect's. */
export interface CounterExileReplacement {
  readonly event: "would-counter-spell";
}

/** "If a player [who] would draw a card, [this permanent's controller] draws a
 * card instead" (Notion Thief — ROADMAP Phase 11 EG-6). Applied in
 * `Game.drawCard`. */
export interface DrawRedirectReplacement {
  readonly event: "would-draw";
  /** Whose draw is replaced, relative to this permanent's controller. */
  readonly who: "opponent" | "you" | "any-player";
  /** The replacement: the source's controller draws instead (Notion Thief —
   * `who: "opponent"`: "instead that player skips that draw and you draw a
   * card"), or that player draws that many instead (`{ modify: { set: 2 } }`
   * for "if you would draw a card, draw two cards instead" — gate it with the
   * static's `condition`). Neither applies again to the draws it makes (rule
   * 614.5).
   *
   * Several `"you-draw"` redirects pass one draw along between them, each
   * applying once (the Notion Thief rulings): the draw an opponent's Thief
   * hands its controller can be handed on by a Thief of one of *their*
   * opponents, so two players each with one in a duel leave the draw where it
   * began. A token stack of them is that many effects.
   *
   * `"win-game"` is Laboratory Maniac's and Jace, Wielder of Mysteries's
   * "if you would draw a card while your library has no cards in it, you
   * win the game instead": `who: "you"` with `whileLibraryEmpty`. It applies
   * even though no card could be drawn (rule 614.11), and replaces the draw
   * whether or not the player can win — one who can't (an opponent's
   * Platinum Angel) neither wins nor loses for it (the rulings).
   *
   * `{ effect }`: the draw becomes the effect (rule 614.1a): "if you would
   * draw a card, instead look at the top three cards of your library, then
   * put one into your hand and the rest into your graveyard" (Underrealm
   * Lich). With `who: "you"` the effect is its controller's, the drawing
   * player; with another `who` it's still this permanent's controller's, and
   * the drawing player is `"trigger-player"`. It applies though the library
   * is empty (rule 614.11), and the card isn't drawn: no draw trigger, nothing
   * counted as drawn. In a draw of several cards it's finished, any choice in
   * it answered, before the next card is drawn (rule 614.11a). Taken before
   * any `set` on the same draw: of the orders the drawing player could pick
   * (rule 616.1), the engine takes the effect first (AUTHORING §15,
   * "Replacement ordering"). A card the effect draws is a new draw event,
   * which this replacement can't replace again (rule 614.5) but any other may
   * (616.2) — the rest of the effect after a decision in it included
   * (`ParkedSteps.replacing`): Chains of Mephistopheles' "that player
   * discards a card instead. If the player discards a card this way, they
   * draw a card", two of which each make the player discard first. */
  readonly instead: "you-draw" | "win-game" | Instead;
  /** The whole instruction rather than each card: "if you would draw **one
   * or more** cards, you draw that many cards plus one instead" (Quantum
   * Riddler: `{ atLeast: 1 }`), "if an opponent would draw **two or more**
   * cards, instead you and that player each draw a card" (Alms Collector),
   * with `"x"` the number it would have been. */
  readonly instruction?: { readonly atLeast: number };
  /** "If you would draw a card, you **may** instead …" (Abundance): asked of
   * the drawing player as each draw is about to happen, by a `choose-modes`
   * question — "Draw a card" or this replacement (rule 616.1: the affected
   * player chooses which replacement applies; one they don't take, the draw
   * happens). Beside a mandatory effect replacement of theirs (Underrealm
   * Lich), the draw is replaced either way, so "Draw a card" isn't offered. */
  readonly may?: true;
  /** Only a draw a **cycling** ability makes as it resolves (rule 702.29a),
   * of a card this filter matches, read as it is now (in the graveyard, as
   * a rule 702.29a cycled card is): "if a cycling ability of another nonland
   * card would cause you to draw a card" (Unpredictable Cyclone — `{ notTypes:
   * ["land"] }`; "another" holds by itself: this permanent's own cycling
   * starts in a hand). The effect's `"trigger-object"` is the cycled card. */
  readonly byCyclingOf?: CardFilter;
  /** Only a draw while the drawing player's library has no cards in it. */
  readonly whileLibraryEmpty?: boolean;
  /** Only a draw while the drawing player's hand has no cards in it, or at
   * most this many (Blood Scrivener's "while you have no cards in hand" is
   * `0`). */
  readonly whileHandAtMost?: number;
  /** "…except the first one they draw in each of their draw steps" (Notion
   * Thief; Teferi's Ageless Insight's and Bard, King of Dale's "draw two
   * cards instead"): not the first card a player draws during their own
   * turn's draw step, the turn-based draw or not — if that one was skipped,
   * the next card they draw in the step is the first. "They" is the drawing
   * player, whoever's replacement it is (Hullbreacher's opponents, Chains of
   * Mephistopheles' every player). */
  readonly exceptFirstInDrawStep?: boolean;
  /** "The first time you would draw a card each turn" (Reed Richards,
   * Smartest Man; Scion of Halaster): only the player's first draw event of
   * the turn — with `exceptFirstInDrawStep`, the first one that isn't
   * exempted. Read from the turn's history
   * (`PlayerState.wouldDrawThisTurn`), so a permanent that arrives after that
   * draw doesn't apply until the next turn. With `who: "you"` only. */
  readonly firstEachTurn?: boolean;
}

/**
 * A mill, made bigger (rule 614.1a) — Bruvac the Grandiloquent's "if an
 * opponent would mill one or more cards, they mill twice that many cards
 * instead" (`who: "opponent"`, `multiplier: 2`), The Water Crystal's "…they
 * mill that many cards plus four instead" (`plus: 4`). `who` is whose mill,
 * relative to this permanent's controller. Several multiply together, then
 * every `plus` adds up, the way `Game.dealDamage` orders damage's (rule 616.1
 * would let the milled player choose, and that order mills fewer).
 */
export interface MillMultiplierReplacement {
  readonly event: "would-mill";
  readonly who: "opponent" | "you" | "any-player" | "enchanted-player";
  readonly instead: Instead;
}

/**
 * Life about to be gained, changed — Bilbo, Birthday Celebrant's "if you
 * would gain life, you gain that much life plus 1 instead" (`who: "you"`,
 * `plus: 1`), and "your opponents can't gain life" (The Lord of Pain —
 * `who: "opponent"`, `prevent: true`; strictly a prohibition, but it stops
 * the same event, lifelink's included). Every `plus` adds up; one `prevent`
 * wins over all of them.
 */
export interface TurnBeginReplacement {
  /**
   * "If [a player] would begin [a turn], that player skips that turn instead"
   * (rules 500.11, 614.1b, 614.10): the turn passes as though it didn't exist,
   * and what waits for "their next turn" goes on waiting (614.10a). Whose it
   * is, read from this permanent's controller: `who`. `extraOnly` is "an extra
   * turn" (Stranglehold). A static's `condition` is "while this artifact is
   * tapped" (Time Vault).
   */
  readonly event: "would-begin-turn";
  readonly who: "you" | "opponent" | "any";
  readonly extraOnly?: true;
  /** "…you may skip that turn instead", asked of that player as it would
   * begin. */
  readonly may?: true;
  /** "If you do, untap this artifact": the first thing that happens in the
   * next turn to actually occur (rule 614.10b, Time Vault's ruling). */
  readonly thenUntapSource?: true;
}

export interface LifeGainReplacement {
  readonly event: "would-gain-life";
  readonly who: "opponent" | "you" | "any-player" | "enchanted-player";
  /** `plus`: "that much life plus 1" (Bilbo). `times`: "twice that much life"
   * (Rhox Faithmender, Boon Reflection), after every `plus`, the order that
   * gains most. `{ effect }`: "if you would gain life, draw that many cards
   * instead" (Lich), that many being `"x"`. */
  readonly instead?: Instead;
  readonly prevent?: boolean;
  /** With `prevent`, the wording is a replacement — "if a player would gain
   * life, that player gains no life instead" (Sulfuric Vortex) — and not "can't
   * gain life": the gain is still attempted, so an exchange of life totals
   * happens (rule 119.7) and a cost of having them gain life can be paid
   * (Invigorate's rulings). */
  readonly gainsNoLifeInstead?: true;
  /** "…that player loses that much life instead" (Tainted Remedy). The
   * player gaining orders it among the others (rule 616.1) and takes the
   * order best for them: a `prevent` first (nothing happens), else this
   * first — so no `plus` or `multiplier` changes the gain it becomes. */
  readonly becomesLoss?: true;
  /** "If a spell or ability would cause its controller to gain life …" (Rain
   * of Gore): only a gain an effect brings to its own controller, never
   * lifelink's (the card's ruling), a cost's, or one a spell gives another
   * player. */
  readonly byOwnSpellOrAbility?: true;
}

/**
 * Life about to be lost, changed (rule 614.1a) — "if an opponent would lose life
 * during your turn, they lose twice that much life instead" (Bloodletter of
 * Aclazotz: a `your-turn` static `condition`). Every loss is one: from an
 * effect, from damage (rule 119.2, though the damage dealt doesn't change:
 * lifelink reads what was dealt, the card's ruling), a life payment (rule 119.4,
 * and they need only have the amount paid), a life total set lower (119.5), an
 * exchange (701.12c).
 */
export interface LifeLossReplacement {
  readonly event: "would-lose-life";
  readonly who: "opponent" | "you" | "any-player" | "enchanted-player";
  /** `{ modify: { times } }` for a doubling; `{ effect }` for something else
   * instead of the loss, which never happens (rule 614.6), "that much" being
   * `"x"`: "you gain life rather than lose life from radiation" (Strong, the
   * Brutish Thespian). An `{ effect }` is read for an effect's loss, a cost's
   * and a set total's, not for damage's (which asks ahead for the floor
   * beside it), so it wants a `from`. */
  readonly instead: Instead;
  /** Only life lost **from radiation**: as a result of the triggered ability
   * rad counters bring (rule 728.1a), a copy of it included. */
  readonly from?: "radiation";
  /** "If your life total would be reduced to 0 or less, instead …" (Enduring
   * Angel): only a loss — any of them, damage's included — that would leave
   * the life total at 0 or less, read once every other replacement has
   * changed the amount, and replaced whole by the `{ effect }` (rule 614.6),
   * "that much" being `"x"`. Not read with the others above: a doubling
   * applies first and may be what brings it to 0. */
  readonly toZeroOrLess?: true;
}

/**
 * A payment of life (rule 119.4 — a cost's, or an effect's "pay N life")
 * replaced (rule 614.1a): "if you would pay life while your library has at
 * least that many cards in it, exile that many cards from the top of your
 * library instead" (Ashiok, Wicked Manipulator). The payment never happens
 * (rule 614.6) — no life is lost, none paid, so no "whenever you pay life" —
 * and `instead.effect` does, this permanent's controller's, `"x"` the life
 * that would have been paid and "that player" the payer. The payment stays
 * made, for an "if you do". Whether life can be paid is unchanged: no more
 * than the payer's life total (the ruling), and the whole amount one way (no
 * split, the ruling). `whileLibraryHasThatMany`: only while the payer's
 * library holds at least that many cards; otherwise it's paid as usual.
 * Applied by `Game.payLife`, through `Game.lifePaymentInstead`.
 */
export interface LifePaymentReplacement {
  readonly event: "would-pay-life";
  readonly who: "you" | "opponent" | "any-player";
  readonly instead: { readonly effect: EffectSpec };
  readonly whileLibraryHasThatMany?: true;
}

/**
 * Damage about to be dealt, changed (rule 614.1a) — "if a source would deal
 * damage to a permanent or player, it deals double that damage … instead"
 * (Dictate of the Twin Gods: `multiplier: 2`, any source, any recipient),
 * "if a creature you control that entered this turn would deal damage, it
 * deals twice that much damage instead" (Neriv: `source`), "…it deals that
 * much damage plus 2 instead" (Torbran: `plus`), "…prevent that damage and
 * each opponent mills that many cards" (The Mindskinner: `prevent` + `then`).
 *
 * `source` is a filter on the source of the damage, from this permanent's
 * controller's side (a departed source as it last existed); `to` narrows
 * the recipient: `"opponent"` (an opponent), `"opponent-side"` (an opponent
 * or a permanent an opponent controls), `"you"`, `"player"` (any player —
 * Tok-Tok, Volcano Born), `"self"` (this permanent).
 * Omitted: anyone's damage, to anything.
 *
 * Applied in `Game.dealDamage` in the order best for the affected player
 * (rule 616.1, `bestDamageOrder`). A `prevent` stops all of it, and `then` is
 * applied as this permanent's controller's effect with `"x"` the damage
 * prevented, `"trigger-object"` the damage's source and `"trigger-recipient"`
 * the one it would have been dealt to (Vigor's "put a +1/+1 counter on that
 * creature") — a player there is `"trigger-player"` too, "that player"
 * (Sokrates, Athenian Teacher's granted "…that player each draw half that
 * many cards").
 */
export interface DamageMultiplierReplacement {
  readonly event: "would-deal-damage";
  /** What happens: a changed amount (`modify`: Dictate of the Twin Gods'
   * `times`, Torbran's `plus`, Hawkeye's `plus: { powerOf: "source" }`, Ojer
   * Axonil's `atLeast`, Ghosts of the Innocent's `half`, a replacement, so
   * unpreventable damage is still halved), an effect instead of any damage
   * (`effect`: "put that many -1/-1 counters on that creature instead",
   * Soul-Scar Mage; not prevention, so it works on damage that can't be
   * prevented, rule 615.12), `prevent` or `redirect`. */
  readonly instead: Instead | DamagePrevention | DamageRedirection;
  /** Only combat (`true`) or only noncombat (`false`) damage. */
  readonly combat?: boolean;
  readonly source?: CardFilter;
  /** Only damage **this permanent** would deal — Wolverine, Best There
   * Is's "double all damage Wolverine would deal". */
  readonly fromSelf?: boolean;
  /** Not damage this permanent would deal: "**another** source you control"
   * (Thor, Asgard's Avenger; Jaya, Venerated Firemage). This object and not its
   * name, so a namesake's damage still counts. */
  readonly fromOther?: true;
  /** Only damage the permanent this Aura or Equipment is attached to would
   * deal — Muzzle's "prevent all damage that would be dealt by enchanted
   * creature", Inquisitor's Flail's doubling. */
  readonly fromAttached?: true;
  /** `"your-side"`: you, or a permanent you control (`toFilter` narrowing
   * just the permanents — Hyperion, Supreme Hero's "you or a Hero you
   * control"); `"attached"`: the permanent this Aura or Equipment is
   * attached to (Inviolability, Shield of the Realm); `"enchanted-player"`:
   * the player this Aura is attached to (Curse of Bloodletting);
   * `"chosen-player-side"`: the player chosen for this permanent
   * (`GameObject.chosenPlayer` — `choosePlayerOnEnter`) or a permanent that
   * player controls (Sawhorn Nemesis), nothing with nobody chosen;
   * `"between-chosen-players"`: damage from a source one of the two players
   * chosen for this permanent controls (`chooseTwoPlayersOnEnter`) to the
   * other chosen player or a permanent that player controls — Bitter Feud's
   * "if a source controlled by one of the chosen players would deal damage to
   * the other chosen player or a permanent that player controls" — the
   * source's controller as it last existed if it has left. */
  readonly to?:
    | "opponent"
    | "opponent-side"
    | "you"
    | "player"
    | "player-or-battle"
    | "self"
    | "your-side"
    | "attached"
    | "enchanted-player"
    | "chosen-player-side"
    | "between-chosen-players";
  /** Not this permanent itself — "**other** permanents you control"
   * (Palisade Giant), "another creature you control" (Vigor). */
  readonly toOther?: true;
  /** Only when the damage is this much or less — Callous Giant's "if a
   * source would deal 3 or less damage to this creature, prevent that
   * damage". */
  readonly ifAtMost?: number;
  /** Only when the damage is this much or more — Forethought Amulet's "if an
   * instant or sorcery source would deal 3 or more damage to you". */
  readonly ifAtLeast?: number;
  /** Only damage to a permanent matching this filter, from this permanent's
   * controller's side, as it is when the damage would be dealt — Iroas, God
   * of Victory's "prevent all damage that would be dealt to attacking
   * creatures you control" is `{ type: "creature", attacking: true,
   * controlledBy: "you" }` with `prevent`. Never a player. */
  readonly toFilter?: CardFilter;
  /** Only damage from a source to **another** permanent that shares a colour
   * with it, each as it is as the damage would be dealt (the source as it
   * last existed, if it has left) — Well-Laid Plans' "prevent all damage that
   * would be dealt to a creature by another creature if they share a color",
   * with `source` and `toFilter` both `{ type: "creature" }`. Never a player. */
  readonly sharesColorWithRecipient?: true;
  /** Only damage a resolving spell or ability that targets the recipient
   * causes a source to deal it — Silhouette's "if a spell or ability that
   * targets that creature would cause a source to deal damage to that
   * creature" (with a `replacement-effect`'s `object`): the spell or ability
   * resolving as the damage is dealt (`GameState.resolvingTargets`), whatever
   * the source is (a fight's other creature too). Never combat damage, which
   * no spell or ability causes. */
  readonly byTargetingRecipient?: true;
  /**
   * "You **may** prevent …" (Battletide Alchemist's "if a source would deal
   * damage to a player, you may prevent X of that damage"): this permanent's
   * controller chooses, each time, for each source and each recipient
   * (its rulings: "the choice for each player is made separately", "each
   * time"). Asked where the damage can wait for a question — before an
   * effect deals it (the dry run that asks rule 616.1's order) and before
   * combat damage — as a `choose-modes` of `mayPreventFor`, the answers kept
   * in `GameState.replacementAnswers` for that event. Where nothing can be
   * asked (damage a mana ability deals), it's taken for damage to its
   * controller and declined for anyone else's, as `bestDamageOrder` answers
   * an order no question asks. With `prevent`, or `redirect` (rule 614.9):
   * Blood of the Martyr's "until end of turn, if damage would be dealt to any
   * creature, **you may** have that damage dealt to you instead", a
   * `replacement-effect` whose controller is asked the same way — and asked
   * even of damage that can't be prevented, since a redirection isn't
   * prevention.
   */
  readonly may?: true;
}

/**
 * Damage prevented (rule 615): nothing dealt, a `damage-prevented` event, and
 * nothing at all if the damage can't be prevented (615.12).
 *
 * `prevent`: `true` all of it; a number "prevent N of that damage" (rule
 * 615.10 — Guardian Seraph's 1, Shield of the Realm's 2), that much of each
 * damage event it applies to; `{ allBut }` "prevent all but N of that damage"
 * (Hyperion, Supreme Hero; Temple Altisaur); `{ half }` "prevent half that
 * damage, rounded up" (Gisela, Blade of Goldnight); `{ count }` "prevent X of
 * that damage, where X is …", counted as the damage would be dealt from this
 * permanent's controller's side (Battletide Alchemist's "the number of
 * Clerics you control" — its ruling), nothing when it's 0; `{ perCounter }`
 * "for each 1 damage that would be dealt to this creature, if it has a +1/+1
 * counter on it, remove a +1/+1 counter from it and prevent that 1 damage"
 * (Rock Hydra): as much of it as this permanent has counters of that kind,
 * one removed for each 1 prevented, read afresh for each source as its damage
 * would be dealt — and one removed for each 1 of damage that can't be
 * prevented and so isn't (rule 615.12, the ruling). Takes no `then`.
 */
export interface DamagePrevention {
  readonly prevent:
    | true
    | number
    | { readonly allBut: number }
    | { readonly half: "up" | "down" }
    | { readonly count: EffectAmount }
    | { readonly perCounter: string };
  /**
   * "If a creature would deal combat damage to **you and/or one or more
   * creatures you control**, prevent X of that damage" (Cover of Winter —
   * rule 615.7): X from **each source**, shared among every one of these
   * recipients it would deal damage to at once, its controller dividing it
   * (the rulings: a 4/4 trampling over two blockers is prevented X in all).
   * With `combat`, as each combat damage step begins, each source matching
   * the replacement's `source` that would deal combat damage gets a shield of
   * X (`prevent`'s number or `count`, read then) from this permanent over
   * these recipients, from this permanent's controller's side — so a double
   * striker is prevented X in each step (the ruling) — gone once the step's
   * damage is dealt (`ActiveReplacement.combatStep`,
   * `Game.mintCombatStepShields`); the division is the shield-share question
   * (`shieldSharesAsked`).
   */
  readonly perSourceTo?: { readonly players?: "you"; readonly permanents?: CardFilter };
  /** What happens right after (615.5), reading the damage as `"x"`. */
  readonly then?: EffectSpec;
  /** With `then`: "if damage **would be dealt to** this creature" — the
   * replacement applies to a simultaneous damage event once (rule 614.5), so
   * in combat its `then` happens once, after all of it, with "that many" the
   * total (Oathsworn Knight's ruling: two blockers, one counter). Without it,
   * "if a creature **would deal** damage to this creature" applies per source
   * (Ironscale Hydra's ruling: a counter per creature). */
  readonly perEvent?: true;
  /** With `then`: its "that many" is the damage even when it can't be
   * prevented and so isn't (rule 615.12 — Jared Carthalion, True Heir's
   * ruling). Without it, "x" is the damage actually prevented (Swans of Bryn
   * Argoll's "prevented this way"). */
  readonly thenCountsUnprevented?: true;
}

/**
 * A redirection (rule 614.9): all of the damage is dealt by the same source to
 * this permanent (`"self"` — Palisade Giant's "all damage that would be dealt
 * to you and other permanents you control is dealt to this creature instead"),
 * to the permanent it's attached to (`"attached"` — Pariah), or to the
 * recipient's controller (`"recipient-controller"` — Treacherous Link), or to
 * the replacement's controller (`"you"` — Blood of the Martyr's "you may have
 * that damage dealt to you instead", a `replacement-effect` with `may`), or to
 * the damage's source's controller, as the source last existed
 * (`"damage-source-controller"` — Harsh Judgment's "it deals that damage to its
 * controller instead"). Does nothing while that isn't a creature, planeswalker or battle on the
 * battlefield, or a player in the game, or is the recipient already; and
 * applies to a damage event once (614.5), so two Palisade Giants don't send it
 * back and forth.
 */
export interface DamageRedirection {
  readonly redirect: "self" | "attached" | "recipient-controller" | "you" | "damage-source-controller";
}
