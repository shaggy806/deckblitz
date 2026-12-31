/**
 * The evaluation's *features*, split out from its weights.
 *
 * This module reads a position into raw numbers, unweighted, and
 * `evaluateState` is a dot product over what it returns: a position read once
 * can be scored under any weights, which is how `bot:fit-scenarios` tries
 * thousands of them.
 *
 * ## Why only some of `EvalWeights` lives here
 *
 * These are the terms the score is *linear* in. Others are deliberately absent:
 *
 * - `landCap` is a threshold *inside* a feature (it decides where `lands`
 *   stops and `extraLands` begins), not a coefficient. It's a hyperparameter
 *   here, passed in.
 * - `opponent` and `otherOpponents` are how per-player scores are *aggregated*
 *   across a table, above this layer.
 * - `crackbackParanoia`, `crackbackMargin`, `crackbackGrowth` and
 *   `crackbackKillShot` aren't
 *   evaluation terms at all — they're knobs on the attack builder's combat
 *   arithmetic (`combat-math.ts`).
 *
 * ## Sign convention
 *
 * Every weight in `EvalWeights` is positive, and terms that are a *cost*
 * (commander damage taken, commander tax) are subtracted rather than carrying
 * a negative weight. Features here are raw magnitudes and {@link featureSign}
 * carries that convention.
 */

import { ableNow } from "./able-now.js";
import { attacksAgain, damageAgainBy } from "./attack-again.js";
import { broughtByAttack } from "./brings-in.js";
import { CASH_IN_SHARE, cashesIn, cashesInRock } from "./cash-in.js";
import { costLosesSource, isManaAbility } from "../abilities.js";
import { journalTotal } from "../journal.js";
import type { TriggeredAbility } from "../abilities.js";
import {
  combatDamageOf,
  computeCharacteristics,
  hasLostAbilities,
  lethalDamageOf,
  playerProtectedFrom,
  staticConditionMet,
  withComputedCache,
} from "../characteristics.js";
import type { Characteristics } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition, Keyword, StaticCondition } from "../cards/define.js";
import { countersASpell, drawsForYou, entersToCounter, lowersToughness, takesASpell } from "../effect-worth.js";
import type { EffectAmount, EffectSpec } from "../effects.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import { usableFromGraveyard } from "../from-graveyard.js";
import { handedRound } from "../handed-round.js";
import { commanderReadiness, landFaces, manaSourceColors, pipsShort } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { StaticPlay } from "../play-permission.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { playerCantLoseGame, playerCantWinGame, playerLifeCantChange, prohibitionsOnPlayer } from "../prohibitions.js";
import { POISON_LETHAL, printedCardName, rulesTextName, settledTally } from "../state.js";
import { HARMFUL_COUNTERS, manaPerTurn, turnTriggerMana } from "../target-polarity.js";
import { playersAttackableNextTurn, readyToBlock } from "../combat/eligibility.js";
import { attackTaxAt, canBlock, combatCreatures, killsAlone, manaToAttackWith } from "./combat-math.js";
import { handCardQuality, handQuality as handQualityOf, qualityIfAdded } from "./hand-worth.js";
import type { KeepWorth } from "./hand-worth.js";
import type { CombatCreature } from "./combat-math.js";
import { damageTimes, multipliesEveryonesDamage } from "./damage-times.js";
import { goneAtEndStep, goneAtOwnUpkeep } from "./gone-at-end-step.js";
import { heldFromAttacking, heldShare } from "./held-tapped.js";
import { goneByNextCombat, lastingShare } from "./running-out.js";
import { isCreatureType } from "../subtypes.js";
import { comingBack } from "./coming-back.js";
import { ONCE_A_ROUND, arrivalsUnder, type ArrivalsOf } from "./creature-flow.js";
import { landsReturned } from "./lands-back.js";
import { publiclyKnown } from "./seat-memory.js";
import { hasColouredLinkedCard, manaOnlyFromLinkedCards } from "./linked-mana.js";
import { liveMana, makesManaByCounters, staysTapped } from "./live-mana.js";
import { lifeTollOf, owedNextUpkeep } from "./upkeep-bill.js";
import { COMMANDER_DAMAGE_LETHAL } from "../view.js";
import type { GameObject, GameState } from "../state.js";

/** The terms the score is linear in, in the order `scoreFeatures` adds them. */
export const FEATURE_KEYS = [
  "life",
  "lifeDanger",
  "commanderDamage",
  "hand",
  "handManaValue",
  "creatures",
  "power",
  "toughness",
  "evasivePower",
  "combatKeywords",
  "untappedCreatures",
  "lands",
  "extraLands",
  "untappedMana",
  "otherPermanents",
  "guards",
  "shields",
  "permanentManaValue",
  "loyalty",
  "counters",
  "library",
  "libraryDanger",
  "graveyard",
  "graveyardCastable",
  "energy",
  "monarch",
  "initiative",
  "emblems",
  "commanderTax",
  "nonlandMana",
  "drawEngines",
  "commanderOnBoard",
  "commanderReady",
  "comingBack",
  "idlePower",
  "extraTokens",
  "threat",
  "answers",
  "resourceTokens",
  "tokenEngines",
  "earlyRemoval",
  "earlyMana",
  "smallTokens",
  "lifeSurplus",
  "trackRecord",
  "handQuality",
  "valueEngines",
  "standingEffects",
  "libraryTop",
  "winAhead",
  "landsReturned",
  "lifeBrink",
  "extraTurns",
  "cardsInReach",
  "owedMana",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type PlayerFeatures = Readonly<Record<FeatureKey, number>>;

/** Features the score subtracts: a cost, held as a positive magnitude under a
 * positive weight. */
const SUBTRACTED: ReadonlySet<string> = new Set([
  "commanderDamage",
  "owedMana",
  "commanderTax",
  "lifeDanger",
  "libraryDanger",
  "idlePower",
  "threat",
  "smallTokens",
  "lifeSurplus",
  "lifeBrink",
]);

/**
 * Where life stops being a resource and starts being the game.
 *
 * `life` is linear, and `bot:audit`'s curve check has always said so: losing
 * five at 8 life and at 40 score identically, ratio 1.00. No weight fixes
 * that — a weight scales a curve, it cannot bend one — so the bend has to be
 * a feature.
 *
 * It's expressed as *distance below a threshold* rather than as a transform of
 * `life` (a `sqrt`, say) for one property worth more than elegance: the term is
 * strictly additive, so `lifeDanger: 0` reproduces the old evaluation exactly.
 * A new feature that can't regress the old one is a much easier thing to
 * measure, and the sweep can say "zero was right" without anything else having
 * moved.
 *
 * 15 of Commander's 40, i.e. the point at which one more good attack is
 * plausibly lethal.
 */
export const LIFE_DANGER_AT = 15;

/** Where anything on the table that pings is the game: the last points, which
 * `lifeBrink` prices again on top of `lifeDanger`. */
const LIFE_BRINK_AT = 6;

/**
 * The other end of `life`'s curve: past this, a point of life buys less. At a
 * flat 0.5 a point, six life at 35 cost 3 — a card and a half — so a 1/1
 * token that chumped a Craw Wurm there was worth keeping only if worth more
 * than that, while Deadly Dispute trades one for about a card and a Treasure
 * (2.5). `lifeSurplus` takes some of each point above this back — of our own
 * life only. The user's call (2026-10-04): life above 30 counts for less.
 */
const LIFE_SURPLUS_ABOVE = 30;

/** The most toughness one creature counts for (`toughness`). Its combat
 * damage is a separate term, so a Felothar wall that hits with its toughness
 * keeps that in full. */
const TOUGHNESS_CAP = 10;

/**
 * What losing `damage` life from `life` costs the evaluation: `life` a
 * point, plus `lifeDanger` for each point that lands below
 * {@link LIFE_DANGER_AT} — the evaluation's own bend, for the cheap
 * arithmetic that ranks combat moves before any is simulated. Priced
 * linearly, a block at 8 life looked as cheap as one at 40.
 */
export function lifeCost(
  life: number,
  damage: number,
  w: { readonly life: number; readonly lifeDanger: number; readonly lifeSurplus: number },
): number {
  const below = (at: number): number => Math.max(0, LIFE_DANGER_AT - at);
  const above = (at: number): number => Math.max(0, at - LIFE_SURPLUS_ABOVE);
  return (
    damage * w.life +
    (below(life - damage) - below(life)) * w.lifeDanger -
    (above(life) - above(life - damage)) * w.lifeSurplus
  );
}

/**
 * What losing `damage` life from `life` adds to a seat's `threat`, which
 * stands at `threat` now: the power that could come at it counts for more the
 * less life it would find (`THREAT_LIFE` over the life left, at most
 * `MAX_THREAT_SCALE`), with the damage of this turn credited back above
 * `THREAT_LIFE` as the feature credits it. For the same arithmetic as
 * {@link lifeCost}: at 9 life, 8 coming in and thirty creatures to block
 * with, a chump on a 2/2 ranked below eight trades and was never simulated,
 * where the evaluation had it 43 points better than no block, nearly all of
 * it this term.
 */
export function threatRise(life: number, damage: number, threat: number): number {
  if (threat <= 0 || damage <= 0) return 0;
  const scale = (at: number): number => Math.min(MAX_THREAT_SCALE, THREAT_LIFE / Math.max(1, at));
  const left = life - damage;
  const after = left + Math.min(damage, Math.max(0, left - THREAT_LIFE));
  return threat * (scale(after) / scale(life) - 1);
}

/**
 * Where a library stops being a resource and starts being a clock.
 *
 * Same shape and same reasoning as {@link LIFE_DANGER_AT}: milling ten off a
 * 12-card library and off a 52-card one score identically today (ratio 1.00),
 * and drawing from an empty library loses the game outright (rule 104.3c).
 */
const LIBRARY_DANGER_AT = 15;

/** What a card in hand past those its owner has turns left to play counts of
 * one that isn't: a choice of what to play, no more. */
const PAST_PLAYING = 0.1;

/**
 * How many cards a hand of `cards` counts as (`PlayerFeatures.hand`) with
 * `library` left to draw: no more than its owner has turns to play, a land and
 * a spell for each three lands a turn, and a tenth for each past that. A
 * library is a turn a card, so it says nothing of any hand until the library is
 * nearly gone. Counted in full, Enter the Infinite was worth 86 points: a full
 * bot on 40 life drew 91 cards with nothing to win with, and lost to its second
 * draw step after (2026-12-31).
 */
export function countedHand(cards: number, library: number, lands: number): number {
  // An empty library is `losesToNextDraw`'s, or no clock at all.
  if (library === 0) return cards;
  const played = (library + 1) * (1 + lands / 3);
  return cards <= played ? cards : played + PAST_PLAYING * (cards - played);
}

/** `commanderDamage` from the worst damage taken: `d²/21`, so 21 is still
 * 21 and a hit weighs more the nearer the loss. */
const commanderDamageCurve = (taken: number): number => (taken * taken) / COMMANDER_DAMAGE_LETHAL;

/** What a hit that loses the game costs to an arithmetic that only ranks:
 * over anything else a combat does. */
const LOSES_THE_GAME = 1000;

/**
 * What `damage` more from the commander `from` adds to a seat's
 * `commanderDamage` cost, given what each has dealt it (`taken`): the worst
 * of them is what counts. For the same arithmetic as {@link lifeCost}, which
 * ranks blocks before any is simulated: without it, chumping a commander at
 * 32 life came to nothing but the token lost (2026-12-22).
 */
export function commanderDamageCost(
  taken: Readonly<Record<ObjectId, number>>,
  from: ObjectId,
  damage: number,
  w: { readonly commanderDamage: number },
): number {
  const worst = Math.max(0, ...Object.values(taken));
  const after = (taken[from] ?? 0) + damage;
  if (after >= COMMANDER_DAMAGE_LETHAL) return LOSES_THE_GAME;
  return w.commanderDamage * (commanderDamageCurve(Math.max(worst, after)) - commanderDamageCurve(worst));
}

/** The opponents' average hand size at which a counterspell in hand is
 * worth exactly `answers`' weight. */
const ANSWER_HAND = 3;
/** The most the opponents' hands can scale `answers` by. */
const ANSWER_HAND_SCALE_MAX = 2;

/** How much of `answers` a counterspell held now is worth: the living
 * opponents' average hand size over `ANSWER_HAND`, capped at
 * `ANSWER_HAND_SCALE_MAX`. Hand sizes are public. */
function answerHandScale(state: GameState, player: PlayerId): number {
  const opponents = state.turnOrder.filter((p) => p !== player && !state.players[p].hasLost);
  if (opponents.length === 0) return 0;
  const cards = opponents.reduce((n, p) => n + state.zones.perPlayer[p].hand.length, 0);
  return Math.min(ANSWER_HAND_SCALE_MAX, cards / opponents.length / ANSWER_HAND);
}

/** The X a counterspell with one is held up at (Condescend, Syncopate): at 0
 * it asks for nothing, and one open Island "held" it. */
const ANSWER_X = 2;

/** What each counterspell held up beside another is worth, of the one before
 * it: a round of the table seldom has two spells worth one. At the same for
 * each, Aesi's seat passed its fourth turn on Counterspell and Arcane Denial,
 * six mana and its commander there to cast, and countered a 3/2 (a game read
 * by eye, 2026-12-22). */
const NEXT_ANSWER = 0.5;

/** What a counterspell kept for an opponent is worth, by the mana that opponent
 * will have: their land drops so far and the one to come. In full from four;
 * next to nothing against one- and two-drops. In a line until 2026-12-22 (a
 * quarter, a half, three quarters): on the first turn An Offer You Can't
 * Refuse was worth two points of the land, and the tapped one waited for a
 * turn that needed its mana (a game read by eye). */
const ANSWER_BY_MANA: readonly number[] = [0, 0.06, 0.25, 0.75, 1];

/**
 * How much of `answers` the turn of the game leaves: the living opponents'
 * average of {@link ANSWER_BY_MANA}. A counterspell is kept for the spells to
 * come, and on the first turns those are one- and two-drops, which the bots'
 * own rule lets by (a mana rock isn't worth the only counter). Scaled by the
 * hands alone, the reserve was 6 on the first turn as on the tenth: a seat
 * kept its only land for An Offer You Can't Refuse rather than cast its
 * one-mana commander (the kept game ZYHGD, 2026-12-19), and another passed
 * its second turn with Counterspell up rather than cast Lotho. Whole from
 * the fourth round. By the drops, as `earlyRemoval` goes by the turns begun,
 * not by the lands out: a built board stands for the middle of a game
 * whatever lands it gives the other seats.
 */
function answerManaScale(state: GameState, player: PlayerId): number {
  let share = 0;
  let opponents = 0;
  for (const p of state.turnOrder) {
    if (p === player || state.players[p].hasLost) continue;
    share += ANSWER_BY_MANA[Math.min(ANSWER_BY_MANA.length - 1, landDropsHad(state, p) + 1)]!;
    opponents += 1;
  }
  return opponents === 0 ? 0 : share / opponents;
}

/** The turns of a player's own in which removal in hand counts
 * `earlyRemoval` in full: their first three (two until 2026-12-19, when a
 * Teysa Karlov seat spent Bone Shards and a land on a three-mana 2/2 on its
 * third turn, 0.08 above holding it, and the reserve was three-quarters)… */
const EARLY_REMOVAL_ROUNDS = 3;
/** …fading to nothing by this one (the user's report, 2026-11-11: it fell
 * off a cliff at round 3, and the bots spent Swords on a fresh two-mana
 * commander on their third turn). */
const EARLY_REMOVAL_END = 6;

/** `earlyMana` counts a permanent's mana in full through this round… */
const EARLY_MANA_FULL = 2;
/** …and fades to nothing by this one: a Sol Ring on turn one is a third of
 * a player's mana and two turns ahead, by turn six one source among many. */
const EARLY_MANA_END = 6;

/** The state whose round and attack record every state is read with while a
 * `readAsOf` runs. */
let readAs: GameState | null = null;

/**
 * Run `body` with every state read as of `earlier`'s moment: in its round,
 * and with who has attacked whom as it stood there. For scoring a simulated
 * board some turns on against the board it came from (`EvalBotController`'s
 * swing back), so that their difference is what happened in between:
 *
 * - **The round.** What the evaluation ramps by the round — removal held
 *   early, early mana, an elimination's worth — is the same on both. Read a
 *   round later, a held Swords to Plowshares had lost its early reserve
 *   where a cast one had none to lose, and the bot fired it at a wall on its
 *   second turn.
 * - **The attack record** (`threat`). An attack the simulation made is its
 *   own guess at who attacks whom, not something seen: read as a record, it
 *   counted the attacker's whole board against us from then on, on top of
 *   the damage it had just been simulated dealing.
 */
export function readAsOf<T>(earlier: GameState, body: () => T): T {
  const before = readAs;
  readAs = earlier;
  try {
    return body();
  } finally {
    readAs = before;
  }
}

/** The round of the game: every player's first turn is round 1. */
export function roundOf(state: GameState): number {
  const read = readAs ?? state;
  return Math.ceil(read.turn.number / Math.max(1, read.turnOrder.length));
}

/** How many turns `player` has begun: the round, less one while their seat
 * hasn't come round yet this round. What `earlyRemoval` fades by, and not the
 * round itself: a line is scored where it ends, in the next player's turn,
 * and for the last seat of a round that is the next round, so its third turn
 * read as its fourth (the Felothar seat's Infernal Grasp, 2026-12-19, held
 * at half where the first seat's third turn held three-quarters). Extra
 * turns aren't counted. */
function turnsBegun(state: GameState, player: PlayerId): number {
  const read = readAs ?? state;
  const seats = Math.max(1, read.turnOrder.length);
  const round = roundOf(state);
  const offset = (read.turnOrder.indexOf(player) - read.turn.activePlayerIndex + seats) % seats;
  if (offset === 0) return round;
  const activeAt = (read.turn.number - 1) % seats;
  return activeAt + offset >= seats ? round : Math.max(0, round - 1);
}

/** How many land drops `player` has had: one a turn begun (the round, less
 * one while their seat hasn't come round yet this round), less this turn's
 * while it's theirs and no land is down yet — a rollout stops as the next
 * turn begins, before its land drop, and a ramped player read there as
 * behind. Extra turns aren't counted. */
function landDropsHad(state: GameState, player: PlayerId): number {
  const seats = Math.max(1, state.turnOrder.length);
  const round = roundOf(state);
  const offset = (state.turnOrder.indexOf(player) - state.turn.activePlayerIndex + seats) % seats;
  if (offset === 0) return Math.max(0, journalTotal(state, "land-played", player, "count") > 0 ? round : round - 1);
  const activeAt = (state.turn.number - 1) % seats;
  return activeAt + offset >= seats ? round : Math.max(0, round - 1);
}

/** How much of `nonlandMana` counts as `earlyMana` this round: 1 through
 * `EARLY_MANA_FULL`, falling in a line to 0 at `EARLY_MANA_END`. */
function earlyManaShare(state: GameState): number {
  const round = roundOf(state);
  if (round <= EARLY_MANA_FULL) return 1;
  return Math.max(0, (EARLY_MANA_END - round) / (EARLY_MANA_END - EARLY_MANA_FULL));
}

/** `threat` weighs damage against what's left to lose: at this much life a
 * point counts as one, at twice it as a half. */
const THREAT_LIFE = 20;
/** The most one point of damage can count for in `threat`, however close
 * to lethal. */
const MAX_THREAT_SCALE = 10;

/**
 * How many identical noncreature tokens (Treasures, Clues, Food) count in
 * full towards `otherPermanents`; the rest are `extraTokens`. The same shape
 * as `landCap`/`extraLands`, and for a sharper reason: counted in full, a
 * pile was worth 2 points a Treasure without end, so on seed 50 a bot with
 * Old Gnawbone and Atarka pumped its Dragons again and again after the only
 * player it was hitting had died — eighteen Treasures a pump, +640 a batch —
 * and never finished the turn. A turn rarely spends more than a few.
 */
export const TOKEN_CAP = 4;

/**
 * How many more of a pile count as `extraTokens`, past `TOKEN_CAP`; beyond
 * that a token counts for nothing. Bounded so that making them is never a
 * gain without end (seed 50, above), and not zero so that spending them
 * isn't free: with every Treasure past the fourth worth nothing, nineteen
 * Scion of the Ur-Dragon activations paid for with 31 of them scored the
 * same as one (reported from a live game, 2026-11-14).
 */
export const EXTRA_TOKEN_CAP = 8;

/**
 * How many lands past `landCap` count in full, and what each one after counts
 * for. At a flat 2.5 points the nineteenth land was worth more than a card in
 * hand, so God-Eternal Bontu turned none of nineteen into one (103 points
 * played on, 2026-12-16). Not so little that the land drop isn't made: a spare
 * land in hand is about a point (`hand-worth.ts`' `SURPLUS_LAND`).
 */
export const EXTRA_LAND_CAP = 4;
export const SPARE_LAND = 0.5;

export const featureSign = (key: FeatureKey): number => (SUBTRACTED.has(key) ? -1 : 1);

const resourceMemo = new Map<string, boolean>();

/**
 * A token that's spent by sacrificing itself: Treasure, Clue, Food, Blood,
 * Gold. One use and it's gone, so it's `resourceTokens`, not a permanent
 * counted like a Sol Ring — counted as one, "spend a Treasure to cast Sol
 * Ring" scored as giving up a card for nothing, and v2 held its Sol Ring for
 * three turns with the spells it would have cast stuck in hand (seed 20).
 */
function isResourceToken(registry: CardRegistry, name: string): boolean {
  let found = resourceMemo.get(name);
  if (found === undefined) {
    found = registry.has(name) && (registry.get(name).activated ?? []).some((a) => a.cost.sacrifice === "self");
    resourceMemo.set(name, found);
  }
  return found;
}

const EVASION: readonly Keyword[] = [
  "flying",
  "menace",
  "trample",
  "fear",
  "intimidate",
  "skulk",
  "shadow",
  "horsemanship",
  "unblockable",
];

const COMBAT_KEYWORDS: readonly Keyword[] = [
  "first-strike",
  "double-strike",
  "deathtouch",
  "lifelink",
  "vigilance",
  "indestructible",
  "hexproof",
  "shroud",
];

/** What hexproof or shroud adds for each mana of the creature it guards, up
 * to six, and for a commander, in keywords (`combatKeywords`). Small: which
 * creature wears the Boots, not whether to pay for it. */
const GUARDED = 0.1;
const GUARDED_COMMANDER = 0.5;

/** Counter kinds another feature already accounts for, or that measure
 * progress rather than value — or that are no good to whoever has them
 * (`HARMFUL_COUNTERS`: stun, blight, flood; and age, a cumulative upkeep's
 * growing bill). Each used to score 0.5 for its controller, so stunning an
 * opponent's creature lowered our score (the bot audit's Q5, 2026-11-10). */
const UNSCORED_COUNTERS: ReadonlySet<string> = new Set([
  "+1/+1",
  "loyalty",
  "lore",
  "time",
  "age",
  ...HARMFUL_COUNTERS,
]);

/** A +X/+Y or -X/-Y counter (rule 122.1a), which the P/T already counts. */
const PT_COUNTER = /^[+-]\d+\/[+-]\d+$/;

const stationThresholds = new WeakMap<CardDefinition, readonly number[]>();

/** The charge counters at which a station card's station symbols turn on
 * (rules 702.184b, 721.2), least first; empty for a card that isn't one. */
export function thresholdsOf(def: CardDefinition): readonly number[] {
  let known = stationThresholds.get(def);
  if (known === undefined) {
    known = def.activated.some((ability) => ability.station === true)
      ? [
          ...new Set(
            def.static.flatMap((s) => {
              const condition = s.condition;
              if (condition?.kind !== "source") return [];
              const counters = condition.filter.counters;
              const n = counters?.kind === "charge" && counters.compare.op === "gte" ? counters.compare.n : null;
              return typeof n === "number" ? [n] : [];
            }),
          ),
        ].sort((a, b) => a - b)
      : [];
    stationThresholds.set(def, known);
  }
  return known;
}

/** What a station symbol turned on is worth beyond the counters that lit it,
 * in counters: the abilities it has from then on, which nothing else here
 * reads as off until it. Reaching Hearthhull's 2+ is worth a lone blocker's
 * turn at 30 life (the gate's "stations with a creature it can spare from the
 * crackback"), where two counters by themselves are not. */
const LIT = 3;

/**
 * What `amount` charge counters on `def` count for. On a station card, up to
 * its highest station symbol's threshold, past which more counters give it
 * nothing — so stationing it further only taps a creature, a blocker or an
 * attacker lost (a live misplay, 2026-10-07: Hearthhull at 10 counters
 * stationed with a Craw Wurm, read as +3) — and {@link LIT} more for each
 * symbol on. All of them on any other card, and on one that reads its charge
 * counters itself (The Eternity Elevator's X mana).
 */
function chargeWorth(def: CardDefinition, amount: number): number {
  const thresholds = thresholdsOf(def);
  const last = thresholds[thresholds.length - 1];
  if (last === undefined) return amount;
  const lit = LIT * thresholds.filter((n) => amount >= n).length;
  return (readsChargeCounters(def) ? amount : Math.min(amount, last)) + lit;
}

/** Whether something on `def` counts its own charge counters (a
 * `countersOn` amount naming them), so more always matter. */
function readsChargeCounters(def: CardDefinition): boolean {
  const seen = (value: unknown): boolean => {
    if (value === null || typeof value !== "object") return false;
    if (Array.isArray(value)) return value.some(seen);
    const record = value as Record<string, unknown>;
    if ("countersOn" in record && record.counter === "charge") return true;
    return Object.values(record).some(seen);
  };
  return seen(def.activated) || seen(def.triggered) || seen(def.static);
}

function manaValueOf(registry: CardRegistry, name: string): number {
  return registry.has(name) ? manaValue(parseManaCost(registry.get(name).manaCost)) : 0;
}

function hasTapManaAbility(registry: CardRegistry, object: GameObject): boolean {
  const name = rulesTextName(object);
  if (!registry.has(name)) return false;
  return (registry.get(name).activated ?? []).some((a) => a.cost.tap && isManaAbility(a));
}

/** How many untapped permanents of `player`'s tap for mana, a token stack by
 * its count: the mana open to them, a Treasure as a land. */
export function openManaSources(state: GameState, registry: CardRegistry, player: PlayerId): number {
  let open = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player || object.tapped) continue;
    if (hasTapManaAbility(registry, object)) open += object.stackCount ?? 1;
  }
  return open;
}

/** Cards whose abilities put the cards exiled with them back onto the
 * battlefield (`return-exiled-by-source` with `linked: "battlefield"` —
 * Colfenor's Urn), by name, read once. */
const returnsExiledToBattlefield = new Map<string, boolean>();

function returnsExiledCards(registry: CardRegistry, name: string): boolean {
  let known = returnsExiledToBattlefield.get(name);
  if (known === undefined) {
    const def = registry.has(name) ? registry.get(name) : undefined;
    const text = def === undefined ? "" : JSON.stringify([def.triggered, def.activated]);
    known = text.includes('"return-exiled-by-source"') && text.includes('"linked":"battlefield"');
    returnsExiledToBattlefield.set(name, known);
  }
  return known;
}

/**
 * Whether `object`, one of `player`'s cards in exile, waits there to come
 * back: exiled *with* a permanent of theirs, still in the stint it was
 * exiled by (rule 607.2a), that returns its cards to the battlefield — a
 * creature under Colfenor's Urn. Counted as a card still in reach, like one
 * castable from the graveyard; without it a card under the Urn was worth
 * nothing, less than one in the graveyard, and the bot never took the Urn's
 * "you may exile it" (capture 9M59N t22).
 */
function waitsToReturn(state: GameState, registry: CardRegistry, player: PlayerId, object: GameObject): boolean {
  const link = object.exiledWith;
  if (link === undefined || object.owner !== player) return false;
  const source = state.objects[link.source];
  return (
    source !== undefined &&
    source.zone === "battlefield" &&
    source.controller === player &&
    (source.zoneChangeCount ?? 0) === link.zoneChangeCount &&
    returnsExiledCards(registry, rulesTextName(source))
  );
}

function castableFromGraveyard(registry: CardRegistry, object: GameObject): boolean {
  if ((object.grantedFlashbacks?.length ?? 0) > 0) return true;
  if ((object.grantedGraveyardKeywords?.length ?? 0) > 0) return true;
  return registry.has(object.cardName) && usableFromGraveyard(registry, registry.get(object.cardName));
}

/** What a card in exile its player may still cast is worth beside a card in
 * hand ({@link exiledReach}): one on an adventure, whose other half has been
 * used; a foretold one, its {2} paid already; a plotted one, cast for free. */
const ON_ADVENTURE = 0.95;
const FORETOLD = 1.1;
const PLOTTED = 1.2;
/** The same for one under a permission to play it: with no end in sight, and
 * until a turn to come, when only so many of them can be paid for
 * ({@link LIMITED_SHARES}). Under one that ends this turn it is half a card:
 * where that counts is a rollout that plays it (`CombatRolloutController`). */
const PERMITTED = 0.9;
const LIMITED_SHARES = [0.85, 0.85, 0.5, 0.35, 0.2] as const;
const THIS_TURN = 0.5;

/**
 * How much of a card in hand a card in exile still is to `player`, or
 * `"limited"` for one they may play only until a turn to come: an adventure
 * card whose adventure has been cast (rule 715.3d), a foretold or plotted one
 * (702.143, 702.170), and any a permission on the card lets them play
 * (Reckless Impulse's two, the card Gonti took). Nothing read exile, so each
 * of those was a card spent for nothing: in a census of the 8,000 most-played
 * cards (2026-12-16) v2 never cast one whose text is "exile the top cards of
 * your library, you may play them", from Jeska's Will down.
 */
function exiledReach(player: PlayerId, object: GameObject): number | "limited" {
  const permission = object.playPermission;
  if (permission?.player === player) {
    if (permission.expiry === "end-of-turn") return THIS_TURN;
    return typeof permission.expiry === "object" && ("untilPoint" in permission.expiry || "untilTurnOf" in permission.expiry)
      ? "limited"
      : PERMITTED;
  }
  if (object.owner !== player) return 0;
  if (object.plottedOnTurn !== undefined) return PLOTTED;
  if (object.foretold === true) return FORETOLD;
  return object.onAdventure === true ? ON_ADVENTURE : 0;
}

/** A card a delayed trigger will draw (Mishra's Bauble's "at the beginning of
 * the next turn's upkeep"), beside one in hand. */
const DELAYED_DRAW = 0.9;

/** The cards delayed triggers of `player`'s will draw as a step begins: a
 * rollout ends with the turn, before any of them has. */
function drawsOnTheWay(state: GameState, player: PlayerId): number {
  let cards = 0;
  for (const trigger of state.delayedTriggers) {
    if (trigger.controller === player && "step" in trigger.at) cards += drawsPerFiring(trigger.effect);
  }
  return cards * DELAYED_DRAW;
}

/** A card drawn, in the points the evaluation gives it (`hand`). */
const TURN_DRAW = 2;
/** Each mana that untaps for another turn, up to {@link TURN_MANA_CAP} of
 * them: less than the half point a mana buys in mana value, since there isn't
 * always something to spend it on. */
const TURN_MANA = 0.4;
const TURN_MANA_CAP = 10;
/** Each point of damage our creatures could deal in another attack: the half
 * a point a life is worth, halved for what is blocked or stays home. */
const TURN_POWER = 0.25;
/** A planeswalker used once more. */
const TURN_LOYALTY = 1.5;

/** The turns `player` takes beyond one a round: extra turns still to come
 * (rule 500.7) and one beginning now, less those they must skip (614.10). A
 * rollout ends as the next turn begins, so the one a spell just gave has left
 * the queue and is under way. */
function turnsAhead(state: GameState, player: PlayerId): number {
  const queued = state.extraTurns.filter((p) => p === player).length;
  const begun =
    state.turn.isExtra && state.turn.step === "untap" && state.turnOrder[state.turn.activePlayerIndex] === player ? 1 : 0;
  return queued + begun - (state.players[player]?.turnsToSkip ?? 0);
}

/** A permanent's static "you may play … from your graveyard"
 * (`StaticAbility.mayPlay`, `play-permission.ts`). */
interface GraveyardPlay {
  readonly source: GameObject;
  readonly play: StaticPlay;
}

const graveyardPlayMemo = new WeakMap<CardDefinition, readonly StaticPlay[]>();

/** The permissions to play cards from a graveyard among `def`'s statics.
 * Nearly always none, which is all the board's loop pays to know. */
function graveyardPlaysOf(def: CardDefinition): readonly StaticPlay[] {
  let found = graveyardPlayMemo.get(def);
  if (found === undefined) {
    found = def.static.flatMap((ability) => (ability.mayPlay?.from === "graveyard" ? [ability.mayPlay] : []));
    graveyardPlayMemo.set(def, found);
  }
  return found;
}

/** `source`'s graveyard permissions in force: its statics not lost, each
 * one's "as long as" met (rule 604.3). */
function graveyardPlaysInForce(
  state: GameState,
  registry: CardRegistry,
  source: GameObject,
  def: CardDefinition,
  into: GraveyardPlay[],
): void {
  if (graveyardPlaysOf(def).length === 0 || hasLostAbilities(state, registry, source)) return;
  for (const ability of def.static) {
    const play = ability.mayPlay;
    if (play === undefined || play.from !== "graveyard") continue;
    if (ability.condition !== undefined && !staticConditionMet(state, registry, source, ability.condition)) continue;
    into.push({ source, play });
  }
}

/**
 * How many of `cards`, graveyard cards of `player`'s that nothing of their
 * own makes castable, the permissions of `player`'s permanents reach
 * (`plays`): Gisa and Geralf's Zombies, Muldrotha's permanents, the lands
 * under a Crucible of Worlds. Before this they were plain graveyard cards,
 * worth nothing, and a mill that filled the graveyard for them scored as one
 * that didn't.
 *
 * Each permission counts as many cards as it lets its controller play in a
 * turn, since that many are in reach as a hand's cards are: one for "once
 * each turn" (`oncePerTurn`), one of each permanent type for Muldrotha
 * (`perType`), a land and a spell for Coram (`landAndSpell`), every card for
 * one with no limit (Yawgmoth's Agenda) — and one land among them all, the
 * turn's land drop. Which cards: the permission's `filter` and `spell`, read
 * from the card as it lies (the engine judges the face cast, with any
 * `{ amount }` counted from the source — Arcade Gannon's fails closed here).
 *
 * Not read: whose turn it is and whether this turn's use is spent
 * (`yourTurnOnly`, `GameObject.playUses`) — the count is what stays in reach
 * from turn to turn, as a flashback card counts though it can't be cast
 * now, and reading the use would price a cast from the graveyard as the
 * loss of the permission. Nor what the play costs besides mana (`payLife`,
 * `sacrifice`, `exileOthers`), nor another player's graveyard
 * (`anyGraveyard`).
 */
/** The most `lifeAtWill` counts: past this much life, `threat` hardly moves. */
const MAX_LIFE_AT_WILL = THREAT_LIFE;

/**
 * Life `player` can gain at any moment, for no mana and no tap: an ability of
 * theirs whose whole cost is a sacrifice and whose whole effect is "you gain
 * N life" (Zuran Orb's "Sacrifice a land: You gain 2 life", Bottle Gnomes),
 * N for each permanent of theirs that could pay it. `threat` reads it as life
 * already had. Read without it, every land given to Zuran Orb at 18 life
 * lowered `threat` by 3, past what the land was worth, and a seat
 * sacrificed six of them to it with nothing attacking (a live report,
 * 2026-12-10, `docs/bot-misplays.md`). Held back, the life is there for the
 * attack that needs it, and an answer in response to one still sees it.
 */
function lifeAtWill(state: GameState, registry: CardRegistry, player: PlayerId): number {
  let reserve = 0;
  const ours = state.zones.shared.battlefield.filter((id) => {
    const object = state.objects[id];
    return object !== undefined && object.controller === player;
  });
  for (const id of ours) {
    const object = state.objects[id]!;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    for (const ability of registry.get(name).activated ?? []) {
      const { cost, effect } = ability;
      if (cost.mana !== null && cost.mana !== undefined) continue;
      if (cost.tap || cost.untap || cost.payLife !== undefined || cost.removeCounter !== undefined) continue;
      if (cost.addCounter !== undefined || cost.payEnergy !== undefined || cost.options !== undefined) continue;
      if (Object.keys(cost).some((key) => !["mana", "tap", "sacrifice"].includes(key))) continue;
      if (effect === null || effect === undefined || effect.kind !== "gain-life" || effect.who !== "you") continue;
      if (typeof effect.amount !== "number" || ability.targets.length > 0 || ability.resolve !== null) continue;
      const sacrifice = cost.sacrifice;
      if (sacrifice === "self") reserve += effect.amount * (object.stackCount ?? 1);
      else if (typeof sacrifice === "object" && "filter" in sacrifice && sacrifice.count === undefined) {
        const context = { you: player, source: id };
        let payers = 0;
        for (const other of ours) {
          if (matchesFilter(state, registry, other, sacrifice.filter, context)) payers += state.objects[other]!.stackCount ?? 1;
        }
        reserve += effect.amount * payers;
      }
    }
  }
  return Math.min(reserve, MAX_LIFE_AT_WILL);
}

function reachedFromGraveyard(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  plays: readonly GraveyardPlay[],
  cards: readonly ObjectId[],
): number {
  const room = plays.map(({ play }) => ({
    left: play.oncePerTurn === true ? 1 : (play.upTo ?? Infinity),
    types: play.perType === undefined ? null : new Set<string>(play.perType),
    land: play.landAndSpell === true ? 1 : Infinity,
    spell: play.landAndSpell === true ? 1 : Infinity,
  }));
  let reached = 0;
  let landReached = false;
  for (const id of cards) {
    const object = state.objects[id];
    if (object === undefined || !registry.has(object.cardName)) continue;
    const types: readonly string[] = registry.get(object.cardName).types;
    const isLand = types.includes("land");
    if (isLand && landReached) continue;
    for (let i = 0; i < plays.length; i += 1) {
      const { source, play } = plays[i];
      const left = room[i];
      if (left.left <= 0 || (isLand ? left.land : left.spell) <= 0) continue;
      // "You may cast" leaves a land where it is (rule 305.9).
      if (isLand && play.play !== true && play.perType?.includes("land") !== true) continue;
      const slot = left.types === null ? undefined : types.find((type) => left.types?.has(type));
      if (left.types !== null && slot === undefined) continue;
      const context = { you: player, source: source.id };
      if (play.filter !== undefined && !matchesFilter(state, registry, id, play.filter, context)) continue;
      if (!isLand && play.spell !== undefined && !matchesFilter(state, registry, id, play.spell, context)) continue;
      left.left -= 1;
      if (isLand) left.land -= 1;
      else left.spell -= 1;
      if (slot !== undefined) left.types?.delete(slot);
      if (isLand) landReached = true;
      reached += 1;
      break;
    }
  }
  return reached;
}

const count = (c: Characteristics, keywords: readonly Keyword[]): number =>
  keywords.filter((k) => c.keywords.has(k)).length;

/**
 * The mana permanent `id` adds each turn ({@link manaPerTurn}), but none
 * where all of it is the colours of the cards exiled with it and none is: a
 * Chrome Mox with nothing imprinted, or a colourless card, makes no mana
 * (the rulings; `linked-mana.ts`).
 * Counted from the definition alone, an empty Mox was the same mana rock as
 * an imprinted one, and v2 cast one and kept the card (a report from a live
 * game, 2026-11-23: `docs/bot-misplays.md`).
 */
function manaPerTurnOf(state: GameState, registry: CardRegistry, id: ObjectId, def: CardDefinition): number {
  // One that counts something is read off the board (`live-mana.ts`).
  const made = liveMana(state, registry, id, def) ?? manaPerTurn(def);
  if (made <= 0 || !manaOnlyFromLinkedCards(def)) return made;
  return hasColouredLinkedCard(state, registry, id) ? made : 0;
}

/**
 * How much of its mana a turn a tapped permanent still counts for when it
 * doesn't untap during its controller's untap step ({@link staysTapped}).
 * Its mana is gone until something untaps it, and counted in full it was the
 * same rock tapped or not: in a live game (kept game B8NWK, 2026-11-24,
 * `docs/bot-misplays.md`) "{3}: Untap this artifact" scored the same as
 * passing to the last digit at the end of the turn before the bot's own,
 * three lands spare, and Basalt Monolith stayed tapped from turn 20 to the
 * end. Half, not none: it is still one activation from a mana rock, and what
 * is taken off is what tapping it for a spell now costs — 1.5 for the
 * Monolith at `nonlandMana` 1, under what three mana mostly casts (a vanilla
 * 3/3 is worth 5 over the card in hand, a Mind Stone 2). `earlyMana`
 * keeps the full count for the player evaluating: at its 6 a mana, tapping
 * the rock on turn four would read as nine points lost. (An opponent's is
 * taken off there too; and a rock that costs more to untap than it makes
 * counts none of it, `stuckManaShare`.)
 */
const STUCK_MANA_SHARE = 0.5;

/**
 * The share of its mana a turn a tapped {@link staysTapped} permanent counts
 * for: {@link STUCK_MANA_SHARE}, or none when its own way to untap costs more
 * than it makes — Mana Vault's "you may pay {4}" in the upkeep and Grim
 * Monolith's "{4}: Untap" for three mana. Such a rock gave its burst when it
 * was tapped, and its controller pays more to use it again than it brings:
 * in a kept game (MDNZC, 2026-11-28) Opportunistic Dragon took an opponent's
 * tapped Mana Vault, which was dealing them 1 a turn, over the other
 * opponent's Fellwar Stone, the Vault's half of three mana outscoring the
 * Stone's one.
 */
function stuckManaShare(def: CardDefinition, made: number): number {
  const cost = untapCostOf(def);
  return cost !== null && cost > made ? 0 : STUCK_MANA_SHARE;
}

/** The mana value of the cheapest of a permanent's own ways to untap itself:
 * an activated "{N}: Untap this", or a trigger's "you may pay {N}. If you do,
 * untap this". `null` when it has neither. */
function untapCostOf(def: CardDefinition): number | null {
  let least: number | null = null;
  const consider = (cost: string | null | undefined): void => {
    if (typeof cost !== "string") return;
    const value = manaValue(parseManaCost(cost));
    if (least === null || value < least) least = value;
  };
  const untapsSelf = (effect: EffectSpec | null | undefined): boolean =>
    effect !== null && effect !== undefined && effect.kind === "untap" && effect.target === "source";
  for (const ability of def.activated) {
    if (ability.cost.tap !== true && untapsSelf(ability.effect)) consider(ability.cost.mana);
  }
  for (const ability of def.triggered) {
    const effect = ability.effect;
    if (effect !== null && effect !== undefined && effect.kind === "may" && untapsSelf(effect.effect)) consider(effect.cost);
  }
  return least;
}

const reductionMemo = new WeakMap<CardDefinition, number>();

/**
 * The mana a permanent saves its controller each turn: the generic mana its
 * best static takes off spells they cast (Goblin Electromancer 1, Urza's
 * Incubator 2; 1 for a counted amount), once, as for one spell a turn.
 * Counted with {@link manaPerTurn} in `nonlandMana`, so a reducer is a mana
 * rock for the spells it reaches. The audit's Q4 ("cost reduction as mana").
 *
 * Not one that reaches only a way of casting (`SpellCastClause.via`:
 * Catalyst Stone's "flashback costs you pay cost {2} less"): it takes
 * nothing off a spell cast from the hand, so it is no mana rock, and is
 * priced as the standing effect it is (`standingWorth`, which takes off only
 * what this counted). The engine prices such a cast exactly in the offer
 * (`Game.pricedVia`); this estimate, made off the board, read the clause's
 * caster and nothing else, and counted the Stone as two mana a turn.
 */
function reductionPerTurn(def: CardDefinition): number {
  let found = reductionMemo.get(def);
  if (found === undefined) {
    found = 0;
    for (const ability of def.static) {
      const mod = ability.costModification;
      if (mod?.reduceGeneric === undefined || mod.when?.caster === "opponent" || mod.when?.via !== undefined) continue;
      found = Math.max(found, typeof mod.reduceGeneric === "number" ? Math.max(0, mod.reduceGeneric) : 1);
    }
    reductionMemo.set(def, found);
  }
  return found;
}

/** A trigger that fires once in a permanent's life — its own entering, dying,
 * leaving, being cast — draws once, not every turn. */
function isOneShot(trigger: TriggeredAbility["trigger"]): boolean {
  if (trigger.on === "this-cast" || trigger.on === "this-cycled" || trigger.on === "this-discarded") return true;
  const who = (trigger as { readonly who?: unknown }).who;
  // A generic trigger event that happens to its own permanent at most once
  // in its life: it becomes monstrous or renowned once (rules 701.37b,
  // 702.112b), and stays so.
  if (trigger.on === "event") {
    return who === "self" && (trigger.event === "becomes-monstrous" || trigger.event === "becomes-renowned");
  }
  return (
    who === "self" &&
    // A door is unlocked, a class reaches a level and a card is turned face up
    // once.
    (trigger.on === "door-unlocked" ||
      trigger.on === "class-level-gained" ||
      trigger.on === "turned-face-up" ||
      trigger.on === "enters-battlefield" ||
      trigger.on === "dies" ||
      trigger.on === "leaves-battlefield" ||
      trigger.on === "put-into-graveyard" ||
      trigger.on === "transforms")
  );
}

/** What takes a target permanent away for good: destroyed, exiled, dealt
 * damage, or shuffled or put into its owner's library (Chaos Warp, Terminus'
 * fellows). Not a return to hand, which is tempo. */
const REMOVES_TARGET: ReadonlySet<unknown> = new Set([
  "destroy",
  "exile",
  "damage",
  "shuffle-into-library",
  "put-on-library",
]);

/** Whether `node` itself takes its target away: `REMOVES_TARGET`, or a -N/-N
 * that kills (`shrinksToDeath`). */
function takesAway(node: { readonly kind?: unknown; readonly target?: unknown; readonly toughness?: unknown }): boolean {
  return typeof node.target === "number" && (REMOVES_TARGET.has(node.kind) || shrinksToDeath(node));
}

/** Whether `effect` takes a target away (`takesAway`). */
function removes(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(removes);
  if (takesAway(effect)) return true;
  return Object.values(effect).some((value) => value !== null && typeof value === "object" && removes(value));
}

/** Whether a target spec, written out, can only name something of ours. */
const oursAlone = (text: string): boolean =>
  text.includes("you-control") || text.includes('"whose":"you"') || text.includes('"ownedBy":"you"');

/** What else takes a target permanent off its controller's board. */
const ALSO_TAKES: ReadonlySet<unknown> = new Set(["return-to-hand", "gain-control", "sacrifice-target"]);

/** The kinds of effect in `node`'s tree that take a permanent they target off
 * its controller's board: what `isRemoval` reads (`takesAway`), and a return to
 * hand, a theft, a sacrifice and a fight beside it. For the tools that log and
 * judge what the bots' removal is spent on (`bot:judge`, `bot:removals`,
 * `bot:engines`, `bot:losses`): each had its own list, and none a -N/-N. */
export function removalKinds(node: unknown, found: Set<string> = new Set()): Set<string> {
  if (node === null || typeof node !== "object") return found;
  const { kind, target, a, b } = node as { readonly kind?: unknown; readonly target?: unknown; readonly a?: unknown; readonly b?: unknown };
  const takes =
    takesAway(node) ||
    (ALSO_TAKES.has(kind) && typeof target === "number") ||
    (kind === "fight" && (typeof a === "number" || typeof b === "number"));
  if (takes) found.add(String(kind));
  for (const value of Object.values(node)) removalKinds(value, found);
  return found;
}

/** Target specs that can name an opponent's creature: one that says
 * creature, any target, or a permanent of no type named (Beast Within's
 * "target permanent", Despark's of mana value four or more, Assassin's
 * Trophy's an opponent controls) — those last were no removal to the bots
 * until 2026-12-20 (`bot:tags -- --check creature-removal`). */
function aimsAtCreatures(specs: readonly unknown[]): boolean {
  return specs.some((spec) => {
    const text = JSON.stringify(spec);
    if (oursAlone(text)) return false;
    if (text.includes("any-target")) return true;
    if (text.includes("creature")) return !text.includes("noncreature") && !text.includes("spell");
    if (!text.includes("permanent")) return false;
    // A permanent of types named (Fracture's artifact, enchantment or
    // planeswalker) is no creature; one only not a land (Abrupt Decay) is.
    const named = /"(?:type|types|typesAnyOf)":(\[[^\]]*\]|"[^"]*")/.exec(text);
    return named === null || named[1]!.includes("creature");
  });
}

/** A -N/-N that kills most creatures it's aimed at: toughness lowered by two
 * or more, or by an X (Dismember's -5/-5, Grasp of Darkness' -4/-4). */
function shrinksToDeath(node: { readonly kind?: unknown; readonly toughness?: unknown }): boolean {
  if (node.kind !== "modify-pt") return false;
  const t = node.toughness as EffectAmount | undefined;
  return typeof t === "number" ? t <= -2 : t !== undefined && lowersToughness(t);
}

const removalMemo = new WeakMap<CardDefinition, boolean>();

/** An instant or sorcery that kills a target creature: Swords to Plowshares,
 * Murder, Lightning Bolt — the cards `earlyRemoval` holds back. */
export function isRemoval(def: CardDefinition): boolean {
  let found = removalMemo.get(def);
  if (found === undefined) {
    // A mode of a modal spell counts on its own: Abrade's "3 damage to
    // target creature".
    const ways = [
      { targets: def.targets ?? [], effect: def.effect },
      ...(def.castModal?.modes ?? []).map((mode) => ({ targets: mode.targets ?? [], effect: mode.effect })),
    ];
    found =
      (def.types.includes("instant") || def.types.includes("sorcery")) &&
      ways.some((way) => aimsAtCreatures(way.targets) && removes(way.effect));
    removalMemo.set(def, found);
  }
  return found;
}

/** An instant or sorcery that destroys, exiles or damages a target
 * noncreature permanent too — Beast Within, Vindicate, Anguished Unmaking:
 * an answer to an Equipment or an Aura that `isRemoval` (creatures alone)
 * doesn't name. */
export function answersAPermanent(def: CardDefinition): boolean {
  if (!def.types.includes("instant") && !def.types.includes("sorcery")) return false;
  // A modal spell's mode on its own, as `isRemoval` reads them: Abrade's
  // "destroy target artifact" (2026-12-20).
  const ways = [
    { targets: def.targets ?? [], effect: def.effect },
    ...(def.castModal?.modes ?? []).map((mode) => ({ targets: mode.targets ?? [], effect: mode.effect })),
  ];
  return ways.some(
    (way) =>
      removes(way.effect) &&
      way.targets.some((spec) => {
        const text = JSON.stringify(spec);
        // Not "nonartifact" (Go for the Throat), "noncreature" or the like.
        return !oursAlone(text) && /(?<!non)(?:permanent|artifact|enchantment|planeswalker)/.test(text);
      }),
  );
}

const answerMemo = new WeakMap<CardDefinition, boolean>();

/** Does this effect change what a spell or ability is aimed at? Anywhere in
 * the tree. */
function redirects(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(redirects);
  if ((effect as { readonly kind?: unknown }).kind === "change-targets") return true;
  return Object.values(effect).some((value) => value !== null && typeof value === "object" && redirects(value));
}

/** A card held to answer a spell: its spell (or one of its modes) counters
 * one or changes its target, or it's a creature that counters one as it
 * enters. Counterspell, Negate, Cryptic Command, Transcendent Dragon;
 * Deflecting Swat, and Untimely Malfunction, whose second mode sends a
 * removal spell somewhere else — held for that it is worth the `answers`
 * reserve, and it went at an Arcane Signet for its first mode (a friend's
 * report, kept game 39D25-1, 2026-11-27). */
export function isAnswer(def: CardDefinition): boolean {
  let found = answerMemo.get(def);
  if (found === undefined) {
    const quick = def.types.includes("instant") || (def.keywords ?? []).includes("flash");
    found =
      countersASpell(def.effect) ||
      countersASpell(def.castModal) ||
      entersToCounter(def) ||
      (quick &&
        (redirects(def.effect) ||
          redirects(def.castModal) ||
          // A spell bounced or exiled off the stack, not countered: Reprieve,
          // Mindbreak Trap (`bot:tags -- --check counterspell`, 2026-12-20).
          takesASpell(def.targets ?? [], def.effect) ||
          (def.castModal?.modes ?? []).some((mode) => takesASpell(mode.targets ?? [], mode.effect))));
    answerMemo.set(def, found);
  }
  return found;
}

/**
 * How much of the table a held answer (`isAnswer`) can answer at all: the
 * share of living opponents who could cast a spell its target allows, read
 * off their commanders' colour identity, which is public. "Counter target
 * multicolored spell" reaches nobody whose deck is one colour or none, and
 * "counter target blue spell" nobody without blue. 1 for an answer that
 * names no such thing, and for a seat with no commander.
 *
 * A Sauron seat passed its third turn, a creature castable, to hold
 * Neutralizing Blast against three opponents on one colour each (a random
 * pod, `bot:second`, 2026-12-11): the reserve was a counterspell's in full.
 */
export function answerReach(state: GameState, player: PlayerId, def: CardDefinition): number {
  const specs = [...(def.targets ?? []), ...(def.castModal?.modes ?? []).flatMap((mode) => mode.targets ?? [])];
  const filters: (Record<string, unknown> | undefined)[] = [];
  for (const spec of specs) {
    if (typeof spec !== "object" || spec === null || (spec as { readonly kind?: unknown }).kind !== "spell") continue;
    filters.push((spec as { readonly filter?: Record<string, unknown> }).filter);
  }
  if (filters.length === 0 || filters.some((filter) => filter === undefined)) return 1;
  const opponents = state.turnOrder.filter((p) => p !== player && !state.players[p].hasLost);
  if (opponents.length === 0) return 1;
  const reached = opponents.filter((p) => {
    const identity = state.players[p].commanderIdentity;
    if (identity === undefined || (state.players[p].commanders ?? []).length === 0) return true;
    return filters.some((filter) => identityMayCast(identity, filter));
  });
  return reached.length / opponents.length;
}

/** Whether a deck of colour identity `identity` could hold a spell `filter`
 * allows, by the filter's colour words alone (anything else it says is left
 * as possible). */
function identityMayCast(identity: readonly string[], filter: Record<string, unknown> | undefined): boolean {
  if (filter === undefined) return true;
  if (filter.multicolored === true && identity.length < 2) return false;
  const colors = filter.colors;
  if (Array.isArray(colors) && colors.length > 0 && !colors.some((c) => identity.includes(c as string))) return false;
  const anyOf = filter.anyOf;
  if (Array.isArray(anyOf) && anyOf.length > 0) {
    return anyOf.some((part) => identityMayCast(identity, part as Record<string, unknown>));
  }
  return true;
}

/**
 * The most a draw engine is credited a round: past it the estimate below is
 * guessing (Consecrated Sphinx at four players would be six), and one engine
 * shouldn't outweigh a board.
 */
const DRAW_RATE_CAP = 3;

/** How much of a library is the kind of card a filtered look takes: a deck
 * is about a third creatures and a little over a third lands. */
const FILTERED_LOOK = 1 / 3;

/** Cards one firing of `effect` draws its controller: the largest fixed
 * `draw` in it (1 for a counted one), halved under an `unless` an opponent
 * can pay to stop it (Rhystic Study, Esper Sentinel), a share of the cards
 * it exiles for them to play, or, with `looks`, of the cards it looks at
 * to put some in hand. 0 if it draws none. `counted` says what a counted
 * draw comes to on a board, `undefined` where it can't (`standingDraw`). */
export function drawsPerFiring(
  effect: unknown,
  unless = false,
  looks = false,
  counted?: (amount: unknown) => number | undefined,
): number {
  if (effect === null || typeof effect !== "object") return 0;
  if (Array.isArray(effect)) return Math.max(0, ...effect.map((e) => drawsPerFiring(e, unless, looks, counted)));
  const node = effect as {
    readonly kind?: unknown;
    readonly target?: unknown;
    readonly who?: unknown;
    readonly amount?: unknown;
    readonly whose?: unknown;
    readonly duration?: unknown;
  };
  if (node.kind === "draw" && node.target === undefined && drawsForYou(node.who)) {
    const cards = typeof node.amount === "number" ? Math.max(1, node.amount) : (counted?.(node.amount) ?? 1);
    return unless ? cards / 2 : cards;
  }
  // "Look at the top card of your library; if it's a creature card of the
  // chosen type, you may put it into your hand" (Herald's Horn), for a
  // caller that counts looks (`looks`: a trigger's, in `drawRate`). A look
  // that takes any card takes all it may (Dark Confidant's one). One that
  // takes a kind of card (a `filter`, or cards that go `together`) finds it
  // a third of the time for each card looked at (`FILTERED_LOOK`):
  // Borborygmos Enraged's "put all land cards" among three is one card, not
  // the three its `min` and `max` say.
  if (looks && node.kind === "look-and-choose") {
    const look = effect as {
      readonly zone?: unknown;
      readonly destination?: unknown;
      readonly player?: unknown;
      readonly chooser?: unknown;
      readonly eachChooses?: unknown;
      readonly from?: unknown;
      readonly count?: unknown;
      readonly max?: unknown;
      readonly filter?: unknown;
      readonly together?: unknown;
    };
    const ours = look.player === undefined && look.chooser === undefined && look.eachChooses === undefined && look.from === undefined;
    if (ours && look.zone === "library" && look.destination === "hand") {
      const looked = typeof look.count === "number" ? Math.max(1, look.count) : 1;
      const most = Math.min(looked, typeof look.max === "number" ? Math.max(0, look.max) : 0);
      const aKind = look.filter !== undefined || look.together !== undefined;
      const found = !aKind ? most : most <= 1 ? most * (1 - (1 - FILTERED_LOOK) ** looked) : Math.min(most, looked * FILTERED_LOOK);
      return unless ? found / 2 : found;
    }
  }
  // "Exile the top card of your library, you may play it" (Prosper, Outpost
  // Siege): most of a draw, less when it's this turn or never.
  if (node.kind === "impulse-exile" && node.whose === undefined) {
    const cards = Math.min(3, typeof node.amount === "number" ? Math.max(1, node.amount) : 1);
    return cards * (node.duration === "end-of-turn" ? 0.5 : 0.75) * (unless ? 0.5 : 1);
  }
  const inner = unless || node.kind === "unless";
  return Math.max(
    0,
    ...Object.values(effect).map((value) =>
      value !== null && typeof value === "object" ? drawsPerFiring(value, inner, looks, counted) : 0,
    ),
  );
}

/** Whether an activated ability is there to be used again: not one that costs
 * its permanent, nor one whose effect gives it away, sacrifices it or puts it
 * somewhere else (Humble Defector's "target opponent gains control of it",
 * which read as two cards a turn and was what Demonic Tutor found). */
function usedAgain(ability: CardDefinition["activated"][number]): boolean {
  if (costLosesSource(ability.cost)) return false;
  let kept = true;
  const walk = (value: unknown): void => {
    if (value === null || typeof value !== "object") return;
    const node = value as { readonly kind?: unknown; readonly target?: unknown; readonly who?: unknown };
    if (node.kind === "sacrifice-source" || (node.target === "source" && LEAVES_US.has(node.kind))) {
      if (node.kind !== "gain-control" || (node.who !== undefined && node.who !== "you")) kept = false;
    }
    for (const item of Object.values(value)) walk(item);
  };
  walk(ability.effect);
  return kept;
}
const LEAVES_US: ReadonlySet<unknown> = new Set(["gain-control", "return-to-hand", "put-on-library", "exile", "sacrifice-target"]);

/** An engine's output a round of the table, as `fixed + perOpponent` × the
 * opponents still in: see {@link engineRate}. */
interface EngineRate {
  readonly fixed: number;
  readonly perOpponent: number;
  /** Made each time a creature `filter` takes enters under its controller, or
   * once a turn that one does (`creature-flow.ts`). */
  readonly arriving: readonly { readonly made: number; readonly filter: CardFilter | undefined; readonly onceATurn: boolean }[];
}

/** An engine's making in a round: what comes by itself, what each opponent
 * sets off, and what the creatures to expect do. */
const perRound = (rate: EngineRate, opponents: number, arrivals: ArrivalsOf): number =>
  rate.fixed +
  rate.perOpponent * opponents +
  rate.arriving.reduce((sum, { made, filter, onceATurn }) => sum + made * (onceATurn ? arrivals(filter).turns : arrivals(filter).each), 0);

/** The creatures a trigger pays for entering under its controller, and whether
 * once a turn only; `null` for a trigger that isn't one. "At the beginning of
 * each upkeep, if you had another creature enter the battlefield under your
 * control last turn" (Ephara, God of the Polis) is one too. */
function arrivingCreatures(t: TriggeredAbility): { readonly filter: CardFilter | undefined; readonly onceATurn: boolean } | null {
  const trigger = t.trigger as { readonly on?: unknown; readonly who?: unknown; readonly filter?: CardFilter };
  // "A Dragon you control" says no more than its type (Lathliss, Dragon Queen).
  const creature = (filter: CardFilter | undefined): boolean =>
    filter?.type === "creature" ||
    (filter !== undefined && filter.type === undefined && typeof filter.subtype === "string" && isCreatureType(filter.subtype));
  if (trigger.on === "enters-battlefield") {
    if ((trigger.who !== "you-control" && trigger.who !== "you") || t.condition !== undefined || !creature(trigger.filter)) return null;
    return { filter: trigger.filter, onceATurn: t.oncePerTurn === true };
  }
  const history = t.condition as
    | { readonly kind?: unknown; readonly what?: unknown; readonly window?: unknown; readonly who?: unknown; readonly filter?: CardFilter }
    | undefined;
  if (trigger.on !== "step-begins" || trigger.who !== "any" || history?.kind !== "turn-history") return null;
  if (history.what !== "entered" || history.window !== "last-turn" || history.who !== undefined || !creature(history.filter)) return null;
  return { filter: history.filter, onceATurn: true };
}

/** How often our own spells and lands are legendary, of those we play: what a
 * trigger on one alone fires beside one on any. Shanid, Sleepers' Scourge drew
 * a card a round by this reading, and was reanimated over Sheoldred, the
 * Apocalypse (the top decks' average lists, 2026-12-16). */
const LEGENDARY_SHARE = 0.3;

/**
 * How often a trigger of our own fires in a round while its permanent is out,
 * for the kinds that fire far less than the once every other is read as.
 * Counted over the 520 kept games by each such permanent's own rounds
 * (2026-12-21): most kinds are near one (a creature of ours dying 0.9, its
 * attack 0.6, its combat damage 0.75), but "becomes the target" 0.1, a block
 * 0.2, being blocked 0.1, untapping 0.2 (it has to have tapped) and an
 * equipped creature's death 0.25. A deck holding one is built for it more
 * than those games' were, so each is set a little above its count.
 * Smuggler's Copter ("attacks or blocks") was two cards a round by its two
 * triggers, and Skullclamp two by a death every round.
 */
const OWN_SHARE: Readonly<Record<string, number>> = {
  "becomes-target self": 0.2,
  "becomes-target you-control": 0.2,
  "becomes-target attached": 0.2,
  "blocks self": 0.2,
  "becomes-blocked self": 0.2,
  "blocked-by self": 0.2,
  "blocked-by attached": 0.2,
  "becomes-untapped self": 0.3,
  "exerted self": 0.3,
  "dies attached": 0.5,
};

/** What pays out once a count of its own counters is reached, spread over the
 * rounds it takes: Midnight Clock's twelfth counter came 0.14 times a round
 * in the kept games, so its seven cards are one a round. Read as nothing for
 * happening once, an opponent's Clock was left alone with the cards on their
 * way, and the plan that would have shot it was worse by 25 points of win
 * chance over eight deals (`bot:judge`, 2026-12-21). */
const COUNTED_DOWN = 0.15;

/** Our own second or third card or spell a turn comes more often than anyone's
 * (`nthShare`): the deck is built for it. Fired 0.27 a round in the kept
 * games, where it was read as every round. */
const OWN_NTH = 1.5;

function firingShare(trigger: unknown): number {
  const t = trigger as {
    readonly on: string;
    readonly event?: unknown;
    readonly who?: unknown;
    readonly nthEachTurn?: unknown;
    readonly nth?: unknown;
    readonly filter?: { readonly supertype?: unknown };
  };
  if (t.on === "counters-put" && t.who === "self" && t.nth !== undefined) return COUNTED_DOWN;
  const seldom = OWN_SHARE[`${t.on === "event" ? String(t.event) : t.on} ${String(t.who)}`] ?? 1;
  const nth = t.who === "you" ? Math.min(1, OWN_NTH * nthShare(t)) : 1;
  return (t.filter?.supertype === "legendary" ? LEGENDARY_SHARE : 1) * seldom * nth;
}

/** A player draws a second card in a turn, and a third, on this share of
 * turns, and casts a second and a third spell: counted over the kept games
 * (544 games, 13,232 turns, 2026-12-19). A person drew a second card on 18%
 * of their own turns and a bot on 15% of its own, almost never on another
 * player's (0.02 a turn), 0.7 a round at a table of four; 0.04 a turn in
 * the first three rounds and 0.38 past the ninth. */
const SECOND_CARD_SHARE = 0.17;
const THIRD_CARD_SHARE = 0.08;
const SECOND_SPELL_SHARE = 0.25;
const THIRD_SPELL_SHARE = 0.06;

/**
 * How often a trigger that counts to an event's `nthEachTurn` fires for one
 * player, of the once a round a trigger on every such event would: the
 * measured share for a second or third card or spell, a half for a count of
 * anything else. A trigger on an opponent's second draw was a half, and one
 * on anyone's was the whole: King T'Challa ("whenever a player draws their
 * second card each turn, you draw a card") read as four cards a round, the
 * cap of three, and was cast over Herald's Horn on three lands for it (the
 * kept game ZHTSY, `docs/bot-misplays.md`). He is 0.7.
 */
function nthShare(trigger: { readonly on: string; readonly nthEachTurn?: unknown }): number {
  const nth = trigger.nthEachTurn;
  if (typeof nth !== "number" || nth <= 1) return 1;
  if (trigger.on === "draws") return nth === 2 ? SECOND_CARD_SHARE : THIRD_CARD_SHARE;
  if (trigger.on === "cast-spell") return nth === 2 ? SECOND_SPELL_SHARE : THIRD_SPELL_SHARE;
  return 0.5;
}

/**
 * How often one opponent does a thing in a round of the table, for a trigger
 * that watches them do it; once for what isn't listed. Counted over the kept
 * games (520 games, 15,788 turns, 2026-12-21): a player casts 1.2 spells a
 * round and loses life 1.1 times, but searches a library 0.15 times, puts an
 * ability on the stack 0.32, attacks on 0.35 of their turns, loses 0.25
 * creatures and sacrifices 0.25 permanents. All of them were read as once
 * each, so Archivist of Oghma ("whenever an opponent searches their
 * library") drew three cards a round, the cap, as Consecrated Sphinx does.
 *
 * What we make them do (discard, have their creatures tapped or dealt
 * damage) is a third each, once a round in all: they were seen discarding
 * 0.07 times a round, but the deck that holds Waste Not makes them.
 */
const OPPONENT_SHARE: Readonly<Record<string, number>> = {
  "searches-library": 0.15,
  "shuffles-library": 0.15,
  "activates-ability": 0.3,
  "attack-with": 0.35,
  attacks: 0.35,
  "attacks-player": 0.35,
  dies: 0.25,
  sacrifice: 0.25,
  discards: 1 / 3,
  "becomes-tapped": 1 / 3,
  "dealt-damage": 1 / 3,
};
function opponentShare(trigger: { readonly on: string; readonly event?: unknown }): number {
  return OPPONENT_SHARE[trigger.on === "event" ? String(trigger.event) : trigger.on] ?? 1;
}

/** What each opponent does about once a round, whatever they hold. */
const EVERY_ROUND: ReadonlySet<unknown> = new Set(["draws", "cast-spell", "step-begins"]);
const THEM: ReadonlySet<unknown> = new Set(["trigger-controller", "trigger-player", "that-player"]);
/** Whether `who` is the opponent whose doing set a trigger off; of a card put
 * into an opponent's graveyard, its owner (Bloodchief Ascension). */
const isThem = (who: unknown): boolean =>
  THEM.has(who) || (typeof who === "object" && who !== null && (who as { readonly ownerOf?: unknown }).ownerOf === "trigger-object");

/** Life a permanent takes each round from an opponent for what that opponent
 * does: Sheoldred, the Apocalypse's "whenever an opponent draws a card, they
 * lose 2 life". Nobody is named as "each opponent" or a target there, so it was
 * read as nothing, and she as a 4/5. Only what opponents alone set off. */
function punishRate(def: CardDefinition): number {
  let each = 0;
  for (const t of def.triggered) {
    const trigger = t.trigger as { readonly on: string; readonly who?: unknown; readonly nthEachTurn?: unknown; readonly attackingYou?: unknown };
    if (trigger.who !== "opponent" || trigger.attackingYou === true || isOneShot(t.trigger)) continue;
    const taken = mostPerFiring(t.effect, (node) => {
      if (node.kind !== "lose-life" && node.kind !== "damage") return null;
      if (!isThem(node.who) && !isThem(node.target)) return 0;
      return typeof node.amount === "number" ? Math.max(0, node.amount) : 1;
    });
    const often = EVERY_ROUND.has(trigger.on) && t.condition === undefined ? 1 : Math.min(0.5, opponentShare(trigger));
    each += taken * often * nthShare(trigger);
  }
  return each;
}

/** Life a permanent of `def` takes for each card an opponent draws. */
function drawPunished(def: CardDefinition): number {
  let each = 0;
  for (const t of def.triggered) {
    if (t.trigger.on !== "draws" || (t.trigger as { readonly who?: unknown }).who !== "opponent") continue;
    each += mostPerFiring(t.effect, (node) => {
      if (node.kind !== "lose-life" && node.kind !== "damage") return null;
      if (!isThem(node.who) && !isThem(node.target)) return 0;
      return typeof node.amount === "number" ? Math.max(0, node.amount) : 1;
    });
  }
  return each;
}

const DRAWER: ReadonlySet<unknown> = new Set(["active-player", "that-player", "trigger-player", "each-player"]);

/** Whether `def` has every player draw a card more each turn of theirs
 * (Howling Mine, Fevered Visions). */
function everyoneDraws(def: CardDefinition): boolean {
  return def.triggered.some((t) => {
    const trigger = t.trigger as { readonly on: string; readonly who?: unknown };
    return (
      trigger.on === "step-begins" &&
      trigger.who === "any" &&
      mostPerFiring(t.effect, (node) => (node.kind === "draw" ? (DRAWER.has(node.who) ? 1 : 0) : null)) > 0
    );
  });
}

/**
 * What the cards everyone draws are worth to a player who punishes drawing, in
 * cards: with Sheoldred, the Apocalypse out, an opponent's Fevered Visions
 * takes two life from each of them a round, and Kefka's bot destroyed it (21
 * points played on, 2026-12-16). Whoever controls it.
 */
function drawsPunished(state: GameState, registry: CardRegistry, each: number, opponents: number): number {
  if (each === 0) return 0;
  let extra = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    const name = object === undefined ? undefined : rulesTextName(object);
    if (name !== undefined && registry.has(name) && everyoneDraws(registry.get(name))) extra += 1;
  }
  return Math.min(VALUE_RATE_CAP, (extra * each * opponents) / LIFE_PER_CARD);
}

/**
 * What a permanent keeps making each round of the table, one firing making
 * what `perFiring` says. A trigger on what an opponent does fires once per
 * opponent a round (a share of that when only their second draw or spell a
 * turn counts, `nthShare`, and once in all when it's their attack on us);
 * one on anyone's spell, draw or step once per player, by the same share;
 * anything else — our own upkeep, our
 * own spells, combat, a creature entering or dying — about once. Not a
 * one-shot (`isOneShot`). Activated abilities `repeatable` keeps, which
 * usually share a tap or the mana, count the best of them once.
 */
function engineRate(
  def: CardDefinition,
  perFiring: (effect: unknown, targets?: readonly unknown[], activated?: boolean) => number,
  repeatable: (ability: CardDefinition["activated"][number]) => boolean,
): EngineRate {
  let fixed = 0;
  let perOpponent = 0;
  const arriving: EngineRate["arriving"][number][] = [];
  for (const t of def.triggered) {
    if (isOneShot(t.trigger)) continue;
    const made = perFiring(t.effect, t.targets) * firingShare(t.trigger);
    if (made === 0) continue;
    const creatures = arrivingCreatures(t);
    if (creatures !== null) {
      arriving.push({ made, ...creatures });
      continue;
    }
    const trigger = t.trigger as {
      readonly on: string;
      readonly who?: unknown;
      readonly nthEachTurn?: unknown;
      readonly attackingYou?: unknown;
    };
    // An intervening "if" (rule 603.4) gates every firing — Ophiomancer
    // makes a Snake each upkeep only while it has none — so it's about once,
    // however many players' steps it watches. An opponent attacking *us*
    // (Ever-Watching Threshold, Isperia) is one of their targets, not every
    // opponent's every turn: about once too.
    if (t.condition !== undefined) {
      fixed += made;
    } else if (trigger.who === "opponent" && trigger.attackingYou !== true) {
      perOpponent += made * nthShare(trigger) * opponentShare(trigger);
    } else if (
      trigger.who === "any" &&
      (trigger.on === "cast-spell" || trigger.on === "draws" || trigger.on === "step-begins")
    ) {
      fixed += made * nthShare(trigger);
      perOpponent += made * nthShare(trigger);
    } else {
      fixed += made;
    }
  }
  let activated = 0;
  for (const a of def.activated) {
    if (repeatable(a)) activated = Math.max(activated, perFiring(a.effect, a.targets, true));
  }
  return { fixed: fixed + activated, perOpponent, arriving };
}

const drawMemo = new WeakMap<CardDefinition, EngineRate>();

/**
 * How many cards a permanent keeps drawing its controller each round of the
 * table — 0 for one that doesn't. An upkeep draw (Phyrexian Arena), a draw on
 * others entering, dying or being cast, a repeatable activated or loyalty
 * ability that draws. Not a one-shot: a Solemn Simulacrum draws once, when it
 * dies, and a Mind Stone once, when it's sacrificed. The audit priced
 * Phyrexian Arena at a quarter of a Grizzly Bears, because nothing counted
 * what it keeps doing.
 *
 * By rate ({@link engineRate}), so Rhystic Study, which draws off every
 * opponent's spell, isn't scored the same as Phyrexian Arena's one card a
 * turn. Each firing draws what {@link drawsPerFiring} says. Arena is 1 by
 * construction, so `drawEngines` prices a card a round. Exported for
 * `bot:tags`, which checks it against Scryfall's draw-engine tags.
 */
export function drawRate(def: CardDefinition, opponents: number, arrivals: ArrivalsOf = ONCE_A_ROUND): number {
  let rate = drawMemo.get(def);
  if (rate === undefined) {
    rate = engineRate(
      def,
      // A trigger's look at the top of the library counts (Herald's Horn);
      // an ability's doesn't: its cost is what it is worth, and a
      // planeswalker's last ability isn't used every round.
      (effect, _targets, activated) => drawsPerFiring(effect, false, activated !== true),
      (a) => usedAgain(a) && !isManaAbility(a),
    );
    drawMemo.set(def, rate);
  }
  return Math.min(DRAW_RATE_CAP, perRound(rate, opponents, arrivals));
}

/** A card put straight into play, in cards drawn: itself, and the mana and the
 * turn it would have taken (a creature is six or seven points on the board,
 * a card in hand two). */
const INTO_PLAY = 2.5;

/**
 * Cards one firing of `effect` brings its controller but by drawing: off the
 * library until one fits (The Prismatic Bridge), or a target in a graveyard
 * back to hand (Oversold Cemetery) or into play (Debtors' Knell, Sheoldred,
 * Whispering One). Two thirds of it for a small one or one of a type only
 * (Alesha, Who Laughs at Fate; Seluma, Light of Aysen's Angels), half where
 * each is paid for.
 */
function recoversPerFiring(effect: unknown, targets: readonly unknown[] = [], paid = false): number {
  if (effect === null || typeof effect !== "object") return 0;
  if (Array.isArray(effect)) return Math.max(0, ...effect.map((e) => recoversPerFiring(e, targets, paid)));
  const node = effect as { readonly kind?: unknown; readonly target?: unknown; readonly who?: unknown; readonly put?: unknown; readonly cost?: unknown };
  const buried = typeof node.target === "number" ? JSON.stringify(targets[node.target] ?? null) : "";
  let cards = 0;
  if (node.kind === "reveal-until" && node.who === undefined) cards = node.put === "battlefield" ? INTO_PLAY : node.put === "hand" ? 1 : 0;
  else if (buried.includes('"card-in-graveyard"') && node.kind === "put-onto-battlefield") cards = INTO_PLAY;
  else if (buried.includes('"card-in-graveyard"') && node.kind === "return-to-hand") cards = 1;
  if (cards > 0) return cards * (/"(manaValue|power|subtype)"/.test(buried) ? 2 / 3 : 1) * (paid ? 1 / 2 : 1);
  const inner = paid || node.cost !== undefined || node.kind === "unless";
  return Math.max(0, ...Object.values(effect).map((value) => (value !== null && typeof value === "object" ? recoversPerFiring(value, targets, inner) : 0)));
}

const recoverMemo = new WeakMap<CardDefinition, EngineRate>();

/**
 * How many cards' worth a permanent brings back or puts into play each round
 * of the table by its triggers ({@link recoversPerFiring}), beside those it
 * draws. A creature that did it was its body and nothing else to both bots:
 * Sheoldred, Whispering One a 6/6, Meren of Clan Nel Toth a 3/4 (180 such
 * permanents read as no engine at all, 2026-12-31).
 */
function recoverRate(def: CardDefinition, opponents: number, arrivals: ArrivalsOf = ONCE_A_ROUND): number {
  let rate = recoverMemo.get(def);
  if (rate === undefined) {
    // Not of one that does it from the graveyard (Genesis).
    const out = { ...def, triggered: def.triggered.filter((t) => (t as { readonly fromGraveyard?: unknown }).fromGraveyard !== true) };
    rate = engineRate(out, (effect, targets) => recoversPerFiring(effect, targets), () => false);
    recoverMemo.set(def, rate);
  }
  return Math.min(DRAW_RATE_CAP, perRound(rate, opponents, arrivals));
}

/** What a counted draw is worth a round while what it counts is none: it can
 * still grow (Zedruu the Greathearted with nothing given away). */
const NONE_COUNTED = 0.5;

/** What a count's filter may ask and still be a count of the standing board:
 * a clause of combat or of this turn (attacking, tapped) says nothing of the
 * next round. */
const STANDING_CLAUSES: ReadonlySet<string> = new Set([
  "type",
  "typesAnyOf",
  "subtype",
  "supertype",
  "colors",
  "controlledBy",
  "ownedBy",
]);

type StandingDraw =
  | { readonly counter: string; readonly grows: number }
  | { readonly countOf: CardFilter };

/** `amount` as a count the board answers from one round to the next: the
 * counters of a kind on its source, or the permanents a plain filter finds.
 * Null for any other. */
function standingAmount(amount: unknown): { readonly counter: string } | { readonly countOf: CardFilter } | null {
  if (amount === null || typeof amount !== "object") return null;
  const keys = Object.keys(amount);
  const read = amount as { readonly countersOn?: unknown; readonly counter?: unknown; readonly countOf?: unknown };
  if (read.countersOn === "source" && typeof read.counter === "string" && keys.length === 2) return { counter: read.counter };
  if (keys.length !== 1 || read.countOf === null || typeof read.countOf !== "object") return null;
  if (!Object.keys(read.countOf).every((clause) => STANDING_CLAUSES.has(clause))) return null;
  return { countOf: read.countOf as CardFilter };
}

/** The counters of `kind` that `effect` puts on its own source each time. */
function growsBy(effect: unknown, kind: string): number {
  if (effect === null || typeof effect !== "object") return 0;
  const node = effect as { readonly kind?: unknown; readonly target?: unknown; readonly counter?: unknown; readonly amount?: unknown };
  if (node.kind === "add-counter" && node.target === "source" && node.counter === kind) {
    return typeof node.amount === "number" ? node.amount : 1;
  }
  return Object.values(effect).reduce((sum: number, value) => sum + growsBy(value, kind), 0);
}

const standingMemo = new WeakMap<CardDefinition, ReadonlyMap<unknown, StandingDraw>>();

/** The counted draws of `def` the board can answer, by their `amount`: those
 * of its triggers, and of an ability that puts the counters it draws for
 * (The One Ring, Insight Engine). Not another ability's: what it costs is
 * most of what it is worth (Slate of Ancestry discards the hand first). */
function standingDraws(def: CardDefinition): ReadonlyMap<unknown, StandingDraw> {
  let found = standingMemo.get(def);
  if (found !== undefined) return found;
  const draws = new Map<unknown, StandingDraw>();
  const walk = (value: unknown, whole: unknown, ability: boolean): void => {
    if (value === null || typeof value !== "object") return;
    const node = value as { readonly kind?: unknown; readonly amount?: unknown };
    const amount = node.kind === "draw" ? standingAmount(node.amount) : null;
    if (amount !== null) {
      if ("counter" in amount) {
        const grows = growsBy(whole, amount.counter);
        if (!ability || grows > 0) draws.set(node.amount, { counter: amount.counter, grows });
      } else if (!ability) {
        draws.set(node.amount, amount);
      }
    }
    for (const item of Object.values(value)) walk(item, whole, ability);
  };
  for (const t of def.triggered) if (!isOneShot(t.trigger)) walk(t.effect, t.effect, false);
  for (const a of def.activated) walk(a.effect, a.effect, true);
  found = draws;
  standingMemo.set(def, found);
  return found;
}

/**
 * {@link drawRate} of the permanent `id`, a draw that counts something
 * standing read at its count: The One Ring's burden counters and the one its
 * next use adds, Honden of Seeing Winds' Shrines, what Zedruu the
 * Greathearted has given away. By the definition alone each is one card a
 * round, so a Ring with four counters was no more to its owner, or to an
 * opponent's removal, than one just cast, and a permanent given away for
 * Zedruu was only a permanent lost.
 */
function drawRateOf(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  def: CardDefinition,
  opponents: number,
  arrivals: ArrivalsOf = ONCE_A_ROUND,
): number {
  const standing = standingDraws(def);
  const object = state.objects[id];
  if (standing.size === 0 || object === undefined) return drawRate(def, opponents, arrivals);
  const counted = (amount: unknown): number | undefined => {
    const draw = standing.get(amount);
    if (draw === undefined) return undefined;
    if ("counter" in draw) return Math.max(NONE_COUNTED, (object.counters[draw.counter] ?? 0) + draw.grows);
    const context = { you: object.controller, source: id };
    let cards = 0;
    for (const other of state.zones.shared.battlefield) {
      if (matchesFilter(state, registry, other, draw.countOf, context)) cards += state.objects[other]?.stackCount ?? 1;
    }
    return Math.max(NONE_COUNTED, cards);
  };
  const rate = engineRate(
    def,
    (effect, _targets, activated) => drawsPerFiring(effect, false, activated !== true, counted),
    (a) => usedAgain(a) && !isManaAbility(a),
  );
  return Math.min(DRAW_RATE_CAP, perRound(rate, opponents, arrivals));
}

/** The most creature tokens one engine is credited a round, for the same
 * reasons as {@link DRAW_RATE_CAP}. */
const TOKEN_RATE_CAP = 3;

/** Creature tokens one firing of `effect` makes its controller: the largest
 * fixed `create-token` count in it (1 for a counted one), of a token that's
 * a creature. 0 if it makes none, or makes them for someone else. */
export function tokensPerFiring(registry: CardRegistry, effect: unknown, targets: readonly unknown[] = []): number {
  if (effect === null || typeof effect !== "object") return 0;
  if (Array.isArray(effect)) return Math.max(0, ...effect.map((e) => tokensPerFiring(registry, e, targets)));
  const node = effect as {
    readonly kind?: unknown;
    readonly token?: unknown;
    readonly count?: unknown;
    readonly who?: unknown;
    readonly of?: unknown;
  };
  if (node.kind === "create-token" && (node.who === undefined || node.who === "you")) {
    if (typeof node.token !== "string" || !registry.has(node.token)) return 0;
    if (!registry.get(node.token).types.includes("creature")) return 0;
    return typeof node.count === "number" ? node.count : 1;
  }
  // A token copy of a creature: the equipped one (Helm of the Host), one that
  // just entered (Miirym's Dragons), a target creature (Kiki-Jiki, The Scarab
  // God's card). Not of an enchanted permanent, which may be an artifact
  // (Mechanized Production), nor of a target that names no creature. One
  // that entered is taken for a creature: eight in the pool copy an artifact
  // or an enchantment instead (Mirrorworks), a value engine all the same.
  // Uncounted until 2026-12-20 (`bot:tags -- --check token-engine`).
  if (node.kind === "create-token-copy" && (node.who === undefined || node.who === "you")) {
    const copiesCreature =
      node.of === "equipped" ||
      node.of === "trigger-object" ||
      (typeof node.of === "number" && JSON.stringify(targets[node.of] ?? null).includes("creature"));
    return copiesCreature ? (typeof node.count === "number" ? node.count : 1) : 0;
  }
  return Math.max(
    0,
    ...Object.values(effect).map((value) =>
      value !== null && typeof value === "object" ? tokensPerFiring(registry, value, targets) : 0,
    ),
  );
}

const tokenMemo = new WeakMap<CardDefinition, EngineRate>();

/**
 * How many creature tokens a permanent keeps making its controller each
 * round of the table — 0 for one that doesn't. Hero of Bladehold's two
 * Soldiers each attack, Young Pyromancer's Elemental off our instants and
 * sorceries, Elspeth, Sun's Champion's +1, Twilight Drover's activation. Not
 * a one-shot: Beetleback Chief makes its Goblins once, as it enters; nor an
 * ability that costs loyalty (Lord Windgrace's ultimate). The deck autopsies found the token decks' engines cast far less by
 * v2 than by v1 — Hero of Bladehold priced as a 3/4 — because nothing counted
 * what they keep making. Rated like {@link drawRate}.
 */
export function tokenRate(
  registry: CardRegistry,
  def: CardDefinition,
  opponents: number,
  arrivals: ArrivalsOf = ONCE_A_ROUND,
): number {
  let rate = tokenMemo.get(def);
  if (rate === undefined) {
    rate = engineRate(
      def,
      (effect, targets) => tokensPerFiring(registry, effect, targets),
      (a) => usedAgain(a) && !isManaAbility(a) && a.loyaltyCost !== "-x" && (a.loyaltyCost ?? 0) >= 0,
    );
    tokenMemo.set(def, rate);
  }
  return Math.min(TOKEN_RATE_CAP, perRound(rate, opponents, arrivals));
}

/** Life taken from opponents counted as a card: 4 life is a card in the
 * evaluation (`life` 0.5 against `hand` 2). */
const LIFE_PER_CARD = 4;
/** Resource tokens counted as a card: a Treasure is about a mana, a quarter
 * of a card (`resourceTokens` 0.5 against `hand` 2). */
const RESOURCE_TOKENS_PER_CARD = 4;
/** The most one value engine is credited a round, in cards: six Treasures or
 * six life. Below {@link DRAW_RATE_CAP}, as neither is a card. */
const VALUE_RATE_CAP = 1.5;
/** ... and one paid by the creatures entering, whose number is read off the
 * game ({@link arrivalsUnder}): as many as a draw engine. */
const COUNTED_RATE_CAP = DRAW_RATE_CAP;
/** ... and the damage a combat more each turn deals again (`attacksAgain`),
 * which is as much as the team: over 40 kept boards it was worth 13 points
 * beside 8 power, 22 beside 13 and 19 beside 23. */
const AGAIN_CAP = 5;

/**
 * The most `leaf` reads off any one instruction of a firing of `effect`.
 * `leaf` answers for a node it prices (0 for one of its kind that makes
 * nothing for us) and `null` for any other, which is searched. Halved under
 * an `unless` an opponent can pay to stop it (Smothering Tithe), as
 * {@link drawsPerFiring} halves Rhystic Study.
 */
function mostPerFiring(
  effect: unknown,
  leaf: (node: Readonly<Record<string, unknown>>) => number | null,
  unless = false,
): number {
  if (effect === null || typeof effect !== "object") return 0;
  if (Array.isArray(effect)) return Math.max(0, ...effect.map((e) => mostPerFiring(e, leaf, unless)));
  const node = effect as Readonly<Record<string, unknown>>;
  const made = leaf(node);
  if (made !== null) return unless ? made / 2 : made;
  const inner = unless || node.kind === "unless";
  return Math.max(
    0,
    ...Object.values(node).map((value) =>
      value !== null && typeof value === "object" ? mostPerFiring(value, leaf, inner) : 0,
    ),
  );
}

/** Resource tokens (Treasure, Clue, Food: {@link isResourceToken}) one
 * firing of `effect` makes its controller. */
function resourcesPerFiring(registry: CardRegistry, effect: unknown): number {
  return mostPerFiring(effect, (node) => {
    if (node.kind !== "create-token") return null;
    if (node.who !== undefined && node.who !== "you") return 0;
    if (typeof node.token !== "string" || !isResourceToken(registry, node.token)) return 0;
    return typeof node.count === "number" ? node.count : 1;
  });
}

/** Life one firing of `effect` takes from opponents: from each of them
 * (`each`: Zulaport Cutthroat's loss, Purphoros's damage) or from one, a
 * targeted player's loss (Blood Artist). 1 for a counted amount. Damage aimed
 * at a target isn't counted: it may be a creature's. */
export function drainPerFiring(effect: unknown, each: boolean): number {
  return mostPerFiring(effect, (node) => {
    if (node.kind !== "lose-life" && node.kind !== "damage") return null;
    const hitsEach = node.who === "each-opponent";
    const hitsOne = node.kind === "lose-life" && node.who === undefined && typeof node.target === "number";
    if (each ? !hitsEach : !hitsOne) return 0;
    return typeof node.amount === "number" ? Math.max(0, node.amount) : 1;
  });
}

/** The target slots a point of damage can go to a player's face through. */
const REACHES_A_PLAYER: ReadonlySet<unknown> = new Set([
  "any-target",
  "player",
  "opponent",
  "creature-or-player",
  "opponent-or-planeswalker",
  "player-or-planeswalker",
]);
/** What a counted amount of aimed damage is taken to be a firing: "damage
 * equal to that creature's power" (Terror of the Peaks), "X, where X is the
 * number of Dragons you control" (Scourge of Valkas). About a creature's
 * power; a guess, fitted to nothing but the scenario below. */
const AIMED_COUNTED = 3;

/**
 * Damage one firing of a **trigger** aims at a target that may be a player
 * (`REACHES_A_PLAYER`): a point of it is a point of an opponent's life at
 * the least, and a creature killed when that is worth more. {@link
 * drainPerFiring} leaves aimed damage out ("it may be a creature's"), so a
 * permanent that pays for every creature entering after it was worth its
 * body alone: Terror of the Peaks stayed in hand all game behind Dragonlord
 * Atarka, a point and a half more for the bigger attacker (a live misplay,
 * 2026-11-17, `docs/bot-misplays.md`; the training scenario "casts Terror
 * of the Peaks beside Scourge of Valkas, not Atarka"). Triggers only: an
 * activated ping costs its controller a tap or mana each time, and is priced
 * where its use shows.
 */
export function aimedPerFiring(effect: unknown, targets: readonly unknown[] | undefined): number {
  if (targets === undefined) return 0;
  return mostPerFiring(effect, (node) => {
    if (node.kind !== "damage") return null;
    if (typeof node.target !== "number" || !REACHES_A_PLAYER.has(targets[node.target])) return 0;
    return typeof node.amount === "number" ? Math.max(0, node.amount) : AIMED_COUNTED;
  });
}

interface ValueRates {
  readonly punish: number;
  readonly aimed: EngineRate;
  readonly resources: EngineRate;
  readonly drainEach: EngineRate;
  readonly drainOne: EngineRate;
}

const valueMemo = new WeakMap<CardDefinition, ValueRates>();

function valueRates(registry: CardRegistry, def: CardDefinition): ValueRates {
  let rates = valueMemo.get(def);
  if (rates === undefined) {
    const repeatable = (a: CardDefinition["activated"][number]): boolean =>
      usedAgain(a) && !isManaAbility(a) && a.loyaltyCost !== "-x" && (a.loyaltyCost ?? 0) >= 0;
    rates = {
      punish: punishRate(def),
      resources: engineRate(def, (effect) => resourcesPerFiring(registry, effect), repeatable),
      drainEach: engineRate(def, (effect) => drainPerFiring(effect, true), repeatable),
      drainOne: engineRate(def, (effect) => drainPerFiring(effect, false), repeatable),
      aimed: engineRate(def, aimedPerFiring, () => false),
    };
    valueMemo.set(def, rates);
  }
  return rates;
}

/** Life a permanent's printed abilities take from opponents each round of
 * the table: see {@link valueRate}. */
function drainRate(registry: CardRegistry, def: CardDefinition, opponents: number, arrivals: ArrivalsOf = ONCE_A_ROUND): number {
  const rates = valueRates(registry, def);
  return (
    (perRound(rates.drainEach, opponents, arrivals) + rates.punish) * opponents +
    perRound(rates.drainOne, opponents, arrivals) +
    perRound(rates.aimed, opponents, arrivals)
  );
}

/**
 * What an engine that makes neither cards nor creatures keeps paying its
 * controller each round of the table, in cards — 0 for one that doesn't.
 * Resource tokens at {@link RESOURCE_TOKENS_PER_CARD} (Smothering Tithe's
 * Treasures, Tireless Tracker's Clues) and life taken from opponents at
 * {@link LIFE_PER_CARD} (Zulaport Cutthroat, Purphoros, Blood Artist), each
 * by {@link engineRate}. The audit's Q4: Smothering Tithe was a blank
 * four-mana permanent, worth less than a Grizzly Bears, and was never
 * countered or aimed at. A cost reduction is mana, not this:
 * {@link reductionPerTurn}.
 */
function valueRate(registry: CardRegistry, def: CardDefinition, opponents: number, arrivals: ArrivalsOf = ONCE_A_ROUND): number {
  const rates = valueRates(registry, def);
  const made = perRound(rates.resources, opponents, arrivals) / RESOURCE_TOKENS_PER_CARD + drainRate(registry, def, opponents, arrivals) / LIFE_PER_CARD;
  // The cap is a guess at what no text says; a round's creatures are counted.
  const counted = [rates.resources, rates.drainEach, rates.drainOne, rates.aimed].some((rate) => rate.arriving.length > 0);
  return Math.min(counted ? COUNTED_RATE_CAP : VALUE_RATE_CAP, made);
}

/** One way an effect ends the game for the others: every one of `needs` has to
 * hold, and its controller wins, or else someone loses. */
interface GameEnd {
  readonly needs: readonly StaticCondition[];
  readonly wins: boolean;
}
/** How a definition ends the game for the others from the battlefield. */
interface GameEnder {
  /** Its triggers as a step begins: which step, and whether in every
   * player's turn or its controller's alone. */
  readonly triggers: readonly (GameEnd & { readonly step: string; readonly anyTurn: boolean })[];
  /** "If you would draw a card while your library has no cards in it, you win
   * the game instead" (Laboratory Maniac). */
  readonly onEmptyLibrary: boolean;
  /** Whoever it deals combat damage to loses (Phage the Untouchable). */
  readonly onHit: boolean;
}
const NO_ENDER: GameEnder = { triggers: [], onEmptyLibrary: false, onHit: false };
const gameEnders = new WeakMap<CardDefinition, GameEnder>();

/** Where `effect`, resolving for its controller, wins them the game or puts
 * another player out of it, each as the conditions on the way there: the
 * whole effect (Felidar Sovereign), the end of a sequence (Mechanized
 * Production), a loss for each player it names (Angel of Destiny's "each
 * player this creature attacked this turn"). Nothing behind a choice, nor one
 * that has its own controller lose. */
function endsTheGame(effect: EffectSpec | null | undefined, needs: readonly StaticCondition[]): readonly GameEnd[] {
  switch (effect?.kind) {
    case "win-game":
      return effect.who === undefined ? [{ needs, wins: true }] : [];
    case "lose-game":
      return effect.who === "that-player" || effect.target !== undefined ? [{ needs, wins: false }] : [];
    case "sequence":
      return effect.effects.flatMap((one) => endsTheGame(one, needs));
    case "conditional":
      return endsTheGame(effect.then, [...needs, effect.condition]);
    case "for-each-player":
      return endsTheGame(effect.effect, needs);
    default:
      return [];
  }
}

function gameEnderOf(def: CardDefinition): GameEnder {
  let found = gameEnders.get(def);
  if (found === undefined) {
    // From the battlefield alone.
    const standing = def.triggered.filter(
      (ability) =>
        ability.fromCommandZone !== true &&
        ability.fromGraveyard !== true &&
        ability.fromExile !== true &&
        ability.whileSuspended !== true &&
        ability.whileCondition === undefined,
    );
    const triggers = standing.flatMap(({ trigger, condition, effect }) =>
      trigger.on === "step-begins" && (trigger.who === "you" || trigger.who === "any")
        ? endsTheGame(effect, condition === undefined ? [] : [condition]).map((end) => ({
            ...end,
            step: String(trigger.step),
            anyTurn: trigger.who === "any",
          }))
        : [],
    );
    const onEmptyLibrary = def.static.some(
      ({ replacement }) => replacement?.event === "would-draw" && replacement.instead === "win-game" && replacement.whileLibraryEmpty === true,
    );
    const onHit = standing.some(
      ({ trigger, condition, effect }) =>
        trigger.on === "deals-combat-damage-to-player" &&
        trigger.who === "self" &&
        condition === undefined &&
        effect?.kind === "lose-game" &&
        (effect.who === "trigger-player" || effect.who === "that-player"),
    );
    found = triggers.length === 0 && !onEmptyLibrary && !onHit ? NO_ENDER : { triggers, onEmptyLibrary, onHit };
    gameEnders.set(def, found);
  }
  return found;
}

/** What a creature whose hit alone puts a player out is counted at beside a
 * win already met: it has to get through, and takes one player a turn. */
const ENDS_ON_HIT = 0.5;

/**
 * How near `source`'s controller is to winning by what `def` does from the
 * battlefield ("At the beginning of your upkeep, if you have 50 or more life,
 * you win the game"), 0 to 1: 1 when its intervening `if` (rule 603.4), and
 * any it asks as it resolves, hold as the board stands, or it has none. A
 * count short of the one asked — life, Treasures, counters ({@link shareMet}) —
 * is worth how far past half way it is, squared (40 life of 50 is 0.36, 45 of
 * 50 0.64); any other condition not yet met is 0. A rollout ends before the
 * upkeep the trigger waits for, so nothing else sees it: at 133 life Test of
 * Endurance was worth an enchantment's body, and Oloro cast a board wipe and
 * a Signet ahead of it for twelve turns (the EDHREC average-deck survey,
 * 2026-12-14, `docs/plans/deck-knowledge-survey.md`).
 *
 * One that only has others lose is worth nothing on the way there: counted as
 * a win is, our own Angel of Destiny at 40 life of the 55 she asks for went
 * down ahead of Helga, Skittish Seer, 6.1 ± 2.9 points of win chance worse
 * (QJX3V-1 turn 14, 2026-12-29). Nor is what a hit of ours would do (`ours`):
 * it is an opponent's that has to be answered before it lands.
 */
function winAheadOf(
  state: GameState,
  registry: CardRegistry,
  source: GameObject,
  def: CardDefinition,
  life: number,
  ours: boolean,
): number {
  const { triggers, onEmptyLibrary, onHit } = gameEnderOf(def);
  if (onEmptyLibrary && state.zones.perPlayer[source.controller]?.library.length === 0) return 1;
  let nearest = onHit && !ours ? ENDS_ON_HIT : 0;
  for (const { needs, wins } of triggers) {
    let near = 1;
    for (const condition of needs) {
      if (staticConditionMet(state, registry, source, condition, { includeSelf: true })) continue;
      const past = wins ? Math.max(0, 2 * shareMet(state, registry, source, condition, life) - 1) : 0;
      near *= Math.min(1, past * past);
    }
    nearest = Math.max(nearest, near);
  }
  return nearest;
}

/** What a win one draw away is of one in hand: the draws to it are turns the
 * game may not have left. Seventh from the top is 0.25. */
const DRAWN_TO = 0.82;

const winsOnCast = new WeakMap<CardDefinition, number>();

/** How many spells named `def` its caster must have cast, the last of them
 * counted, for it to win them the game: 2 for Approach of the Second Sun, 0
 * for a card that says nothing of the kind. */
function castsToWin(def: CardDefinition): number {
  let found = winsOnCast.get(def);
  if (found === undefined) {
    const flat = (needs: readonly StaticCondition[]): readonly StaticCondition[] =>
      needs.flatMap((need) => (need.kind === "all" ? flat(need.of) : [need]));
    found = endsTheGame(def.effect, [])
      .filter(({ wins }) => wins)
      .flatMap(({ needs }) => flat(needs))
      .reduce((most, need) => (need.kind === "spells-cast-this-game" && need.named === def.name ? Math.max(most, need.atLeast) : most), 0);
    winsOnCast.set(def, found);
  }
  return found;
}

/**
 * How near `player` is to a cast that wins them the game for one made before
 * it, 0 to 1: 1 with the card back in hand, and by {@link DRAWN_TO} for each
 * draw to it where everyone saw it put into their library. The first cast was
 * seven life for a card and seven mana, level with passing: two seats of full
 * bots held Approach of the Second Sun, castable, for 13 and 8 turns of
 * theirs, and the one that cast it twice won by it (297 games with players'
 * decks, 2026-12-30; it is in one of twenty).
 */
function secondCastAhead(state: GameState, registry: CardRegistry, player: PlayerId, ours: boolean): number {
  const cast = state.players[player]?.spellNamesCastThisGame;
  const zones = state.zones.perPlayer[player];
  if (cast === undefined || zones === undefined) return 0;
  let nearest = 0;
  for (const name of Object.keys(cast)) {
    const needed = registry.has(name) ? castsToWin(registry.get(name)) : 0;
    if (needed === 0 || (cast[name] ?? 0) < needed - 1) continue;
    const isIt = (id: ObjectId): boolean => state.objects[id]?.cardName === name;
    if (zones.hand.some((id) => isIt(id) && (ours || publiclyKnown(state, id)))) return 1;
    const at = zones.library.findIndex((id) => isIt(id) && publiclyKnown(state, id));
    if (at >= 0) nearest = Math.max(nearest, DRAWN_TO ** (at + 1));
  }
  return nearest;
}

/**
 * Whether an opponent wins the game before we next draw a card, everything
 * standing as it does: their "you win the game" at an upkeep or an end step
 * still to come, its conditions met, or a draw they win by. We have lost then
 * as surely as to a Pact unpaid (`losesByNextUpkeep`): at two kills' worth
 * (`winAhead`) a seat kept Wrath of God, its one answer, for a fuller board
 * and lost to Felidar Sovereign (a probe, 2026-12-29).
 */
export function theyWinFirst(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  const order = state.turnOrder.filter((p) => state.players[p]?.hasLost === false);
  const now = order.indexOf(state.turnOrder[state.turn.activePlayerIndex]!);
  const turnsUntil = (p: PlayerId): number => (order.indexOf(p) - now + order.length) % order.length;
  const ours = turnsUntil(me) || order.length;
  const { step } = state.turn;
  /** Whether `p` still has the start of a turn, or the end of one, to come
   * before our next. */
  const starts = (p: PlayerId): boolean => (turnsUntil(p) === 0 ? step === "untap" || step === "upkeep" : turnsUntil(p) < ours);
  const ends = (p: PlayerId): boolean => (turnsUntil(p) === 0 ? step !== "cleanup" : turnsUntil(p) < ours);
  return state.zones.shared.battlefield.some((id) => {
    const source = state.objects[id];
    if (source === undefined || source.controller === me || state.players[source.controller]?.hasLost !== false) return false;
    const name = rulesTextName(source);
    if (!registry.has(name)) return false;
    const { triggers, onEmptyLibrary } = gameEnderOf(registry.get(name));
    if ((triggers.length === 0 && !onEmptyLibrary) || hasLostAbilities(state, registry, source)) return false;
    const { controller } = source;
    if (playerCantWinGame(state, registry, controller)) return false;
    if (onEmptyLibrary && state.zones.perPlayer[controller]?.library.length === 0 && turnsUntil(controller) < ours) return true;
    return triggers.some(
      (end) =>
        end.wins &&
        (end.anyTurn || (end.step === "end" ? ends(controller) : starts(controller))) &&
        end.needs.every((condition) => staticConditionMet(state, registry, source, condition, { includeSelf: true })),
    );
  });
}

/** A library this short is a round or two of draws from losing its player the
 * game (rule 104.3c): with a card or two more a turn, what keeps them in is
 * the answer to take. */
const LIBRARY_LAST_DRAWS = 5;

/** Whether `player` would have lost by now, or is about to run out of cards,
 * but for something that says they can't lose (rule 104.3b-e). */
function onlyKeptIn(state: GameState, player: PlayerId, zeroLifeOnly: boolean): boolean {
  const p = state.players[player];
  if (p === undefined) return false;
  if (p.life <= 0) return true;
  if (zeroLifeOnly) return false;
  return (
    (state.zones.perPlayer[player]?.library.length ?? Infinity) <= LIBRARY_LAST_DRAWS ||
    (p.counters.poison ?? 0) >= POISON_LETHAL ||
    Object.values(p.commanderDamageTaken).some((taken) => taken >= COMMANDER_DAMAGE_LETHAL)
  );
}

/** What a permanent that says its controller can't lose is worth trying as a
 * target for, while nothing has beaten them yet ({@link decidesTheGame}). */
const KEEPS_IN = 0.25;

/**
 * How far the game turns on `id` alone, a permanent or a spell on its way, 0
 * to 1: it is winning its controller the game ({@link winAheadOf}), or it is
 * all that keeps them from having lost it (Platinum Angel).
 *
 * For what a removal is tried at and not kept from. Ranked by stats, Platinum
 * Angel was the ninth of ten creatures and never tried, with her player on
 * five cards and drawing several a turn (6EWMJ-1 turn 33, 2026-12-29); and an
 * instant waited for Felidar Sovereign to attack, and its player won.
 */
export function decidesTheGame(state: GameState, registry: CardRegistry, id: ObjectId): number {
  const object = state.objects[id];
  if (object === undefined || (object.zone !== "battlefield" && object.zone !== "stack")) return 0;
  const { controller } = object;
  const p = state.players[controller];
  const name = rulesTextName(object);
  if (p === undefined || p.hasLost || !registry.has(name)) return 0;
  const def = registry.get(name);
  const wins =
    gameEnderOf(def) === NO_ENDER || hasLostAbilities(state, registry, object) || playerCantWinGame(state, registry, controller)
      ? 0
      : winAheadOf(state, registry, object, def, p.life, false);
  if (wins >= 1 || object.zone !== "battlefield") return wins;
  const kept = prohibitionsOnPlayer(state, registry, "lose-game", controller).filter(({ source }) => source.id === id);
  if (kept.length === 0) return wins;
  const zeroLifeOnly = kept.every(({ prohibition }) => prohibition.only === "zero-life");
  return Math.max(wins, onlyKeptIn(state, controller, zeroLifeOnly) ? 1 : KEEPS_IN);
}

/** How much of what `condition` counts `source`'s controller has, of the
 * count it asks for: a life total, permanents of a kind (Revel in Riches' ten
 * Treasures, Epic Struggle's twenty creatures), counters on the permanent
 * (Simic Ascendancy), cards in their graveyard (Mortal Combat). 0 for any
 * other. */
function shareMet(state: GameState, registry: CardRegistry, source: GameObject, condition: StaticCondition, life: number): number {
  const you = source.controller;
  switch (condition.kind) {
    case "life-total": {
      const { atLeast } = condition;
      const wanted =
        typeof atLeast === "number" ? atLeast : typeof atLeast === "object" ? state.rules.startingLife + atLeast.startingPlus : undefined;
      if (wanted === undefined || condition.atMost !== undefined) return 0;
      return condition.who === undefined || condition.who === "you" ? life / wanted : 0;
    }
    // "Exactly thirteen" (Triskaidekaphile) is as far off from above.
    case "hand-size": {
      const { atLeast, atMost } = condition;
      if (typeof atLeast !== "number" || condition.filter !== undefined || (condition.who !== undefined && condition.who !== "you")) return 0;
      const held = state.zones.perPlayer[you]?.hand.length ?? 0;
      return typeof atMost === "number" && held > atMost ? atMost / held : held / atLeast;
    }
    case "controls": {
      const matching = state.zones.shared.battlefield.filter(
        (id) =>
          state.objects[id]?.controller === you &&
          !(condition.excludeSelf === true && id === source.id) &&
          matchesFilter(state, registry, id, condition.filter, { you }),
      );
      if (condition.sharingAName === true) {
        const alike = new Map<string, number>();
        for (const id of matching) {
          const name = printedCardName(state.objects[id]!);
          alike.set(name, (alike.get(name) ?? 0) + (state.objects[id]!.stackCount ?? 1));
        }
        return Math.max(0, ...alike.values()) / condition.atLeast;
      }
      const count =
        condition.distinctNames === true
          ? new Set(matching.map((id) => state.objects[id]!.cardName)).size
          : matching.reduce((n, id) => n + (state.objects[id]!.stackCount ?? 1), 0);
      return count / condition.atLeast;
    }
    case "self-counters":
      return "compare" in condition && condition.compare.op === "gte" && typeof condition.compare.n === "number" && condition.counter !== undefined
        ? (source.counters[condition.counter] ?? 0) / condition.compare.n
        : 0;
    case "cards-in-graveyard": {
      const { atLeast, filter } = condition;
      if (typeof atLeast !== "number") return 0;
      const cards = state.zones.perPlayer[you]?.graveyard ?? [];
      return (filter === undefined ? cards : cards.filter((id) => matchesFilter(state, registry, id, filter, { you }))).length / atLeast;
    }
    default:
      return 0;
  }
}

/**
 * What a creature **handed round the table** (`handedRound`: Slicer, Hired
 * Muscle; Alexios) keeps taking from its owner's opponents on their own
 * turns, in cards a round at {@link LIFE_PER_CARD}, capped as the other value
 * engines are: its combat `damage`, twice with double strike, on each
 * opponent's turn. Only while two opponents are left, so that whoever holds
 * it has someone other than its owner to send it at; with one, handing it
 * over is an attack on ourselves and nothing is counted.
 *
 * Without it such a creature was a body like any other: Slicer's front face
 * read as its Vehicle face with 2 more toughness, so its bot sent the
 * Vehicle at the one player with a blocker, whose death scored more than
 * converting, seven times in 19 kept games (a friend's report, 2026-11-27;
 * a round played out from YK9SU-1 turn 8 was 20 points apart).
 */
function roamRate(damage: number, doubleStrike: boolean, opponents: number): number {
  if (opponents < 2) return 0;
  return Math.min(VALUE_RATE_CAP, (Math.max(0, damage) * (doubleStrike ? 2 : 1) * opponents) / LIFE_PER_CARD);
}

/**
 * And what `player`'s Equipment and Auras on such a creature, `id`, pay them a
 * round, in cards under the same cap: "whenever equipped creature deals combat
 * damage to a player" fires on every opponent's turn, twice with double
 * strike. Those turns are past where a rollout ends, and {@link roamRate}
 * reads damage alone, at its cap already for a bare Slicer: Beamtown Beatstick
 * lay beside him unequipped, for a Smoke (PGPXN-1 turn 15, 2026-12-22).
 */
function roamHits(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  player: PlayerId,
  doubleStrike: boolean,
  opponents: number,
): number {
  if (opponents < 2) return 0;
  let made = 0;
  for (const worn of state.zones.shared.battlefield) {
    const object = state.objects[worn];
    if (object?.attachedTo !== id || object.controller !== player) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    for (const { trigger, effect } of registry.get(name).triggered) {
      if (trigger.on !== "deals-combat-damage-to-player" || trigger.who !== "attached") continue;
      made += drawsPerFiring(effect) + resourcesPerFiring(registry, effect) / RESOURCE_TOKENS_PER_CARD;
    }
  }
  return Math.min(VALUE_RATE_CAP, made * (doubleStrike ? 2 : 1) * opponents);
}
/** What a vanilla creature scores over a noncreature permanent of the same
 * mana value before either does anything, less the mana value itself: on the
 * shared weights a creature of mana value N with N power and N toughness is
 * `creatures` 2.5 + its stats N + `untappedCreatures` 0.5 against
 * `otherPermanents`' 2, both with `permanentManaValue`. Half a point over,
 * so that on a quiet board the permanent that keeps working goes first. */
const STANDING_BASE = 1.5;
/** What each level a Class has gained adds to its floor: the ability under the
 * new level bar, which nothing else here reads. At nothing, a level was mana
 * for nothing and none was ever bought (the ability census, 2026-12-16). */
const CLASS_LEVEL = 2.5;
/** What the engine terms already score a permanent, in points a unit of each
 * rate: the shipped weights of `drawEngines`, `valueEngines`, `tokenEngines`
 * and `nonlandMana`. Constants, not the live weights: a feature is a count,
 * and this one is the points those terms leave short. A test holds them to
 * `DEFAULT_WEIGHTS`: `nonlandMana` went from 0.5 to 1 on 2026-12-11 and its
 * copy here stayed, so until 2026-12-23 Urza's Incubator was a point over a
 * creature of its cost, and Jet Medallion and Thought Vessel half of one. */
export const PRICED = { draw: 4, value: 4, token: 2, mana: 1 } as const;

/**
 * What a passive permanent is worth beyond what the engine terms price, in
 * points: 0 for one they already bring up to a creature of its mana value.
 *
 * A noncreature permanent scored `otherPermanents` + half its mana value,
 * less than half a vanilla creature of the same cost, so v2 cast every
 * creature in hand first and an enchantment only with mana left over: in the
 * upgraded decks' games Ghostly Prison was cast in 0 of 8 it could have been,
 * Smothering Tithe in 1 of 11, Parallel Lives in 0 of 4 (2026-11-11). The
 * rates price the engines they know (cards, tokens, Treasures, drain, mana);
 * the long tail (a token doubler, an attack tax, a trigger doubler, a free
 * cast) has no rate. This is the floor under all of them: a card costs about
 * what it is worth, so a permanent that keeps doing something is taken to be
 * worth a creature of its mana value until a rate says more.
 *
 * Only a permanent with a static ability, a trigger that can fire again, or
 * a Saga's chapters: one with only activated abilities is a mana rock or a
 * tool, priced where its use shows, and one whose only trigger is its own
 * entering has done its work (Bitter Reunion). Not an Aura or an Equipment,
 * whose worth is its host's, nor a planeswalker, which `loyalty` prices —
 * except an Equipment `carried` (its controller has a creature to wear it)
 * with a trigger that fires again: "whenever equipped creature attacks" adds
 * nothing to its host's P/T, so Greatsword of Tyr and Mjölnir, Storm Hammer
 * read as bare permanents and Parapet Thrasher took a Worn Powerstone and a
 * Chromatic Lantern over them (kept game PZV3D-3, turns 8 and 10). Not one
 * with a static ability as well: what it grants (Mace of the Valiant's
 * +1/+1 a counter, Skullclamp's) shows on the host, and the floor on top
 * counted it twice (two removal choices `bot:judge` found, one each way).
 */
/**
 * Whether a planeswalker is one to keep rather than spend: no ability of its
 * adds loyalty, so each counter gone is gone for good, and it does something
 * by staying — a static ability of its own (not how it enters), a trigger
 * that can fire again, or a loyalty ability that costs nothing. Narset,
 * Parter of Veils; Kiora, Behemoth Beckoner; Jeska, Thrice Reborn, whose 0
 * triples a creature's combat damage every turn. `loyalty` prices such a
 * planeswalker by its counters alone, so the search spent the last of them
 * like any other (`EvalBotController.spendsLastLoyalty`).
 */
export function staysToWork(def: CardDefinition): boolean {
  if (!def.types.includes("planeswalker")) return false;
  const loyalty = def.activated.filter((a) => a.loyaltyCost !== undefined);
  if (loyalty.some((a) => typeof a.loyaltyCost === "number" && a.loyaltyCost > 0)) return false;
  return (
    loyalty.some((a) => a.loyaltyCost === 0) ||
    def.triggered.some((t) => !isOneShot(t.trigger)) ||
    def.static.some((s) => (s.replacement as { readonly event?: unknown } | undefined)?.event !== "enters-battlefield")
  );
}

/** Whether a static ability is something its permanent does by staying, and
 * not a drawback of having it: that it enters tapped or with counters, that it
 * doesn't untap, a step its controller skips. A Coldsteel Heart was worth more
 * than a Mind Stone for entering tapped (2026-12-31). */
const worksByStaying = (ability: CardDefinition["static"][number]): boolean =>
  (ability.replacement as { readonly event?: unknown } | undefined)?.event !== "enters-battlefield" &&
  !(ability.doesntUntap === true && ability.affects.scope === "self") &&
  ability.skipsSteps?.who !== "you";

/** Whether all `effect` does is cost the permanent's controller: life, or the
 * permanent itself. The Chain Veil's "you lose 2 life" read as something it
 * keeps doing, and it was cast with no planeswalker in sight (2026-12-31).
 * Beside an engine it is that engine's price: without the floor The One Ring
 * waited for a Witch Enchanter, 14 points of win chance the worse (S7AH5-1
 * turn 30). */
function onlyCosts(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") return effect.effects.length > 0 && effect.effects.every(onlyCosts);
  if (effect.kind === "sacrifice-source") return (effect as { readonly then?: unknown }).then === undefined;
  return (effect.kind === "lose-life" || effect.kind === "damage") && (effect as { readonly who?: unknown }).who === "you";
}

function standingWorth(registry: CardRegistry, def: CardDefinition, opponents: number, carried = false): number {
  const lasting = def.triggered.filter((t) => !isOneShot(t.trigger));
  const keepsWorking =
    def.static.some(worksByStaying) || lasting.some((t) => !onlyCosts(t.effect)) || (def.chapters?.length ?? 0) > 0;
  if ((!keepsWorking && lasting.length === 0) || def.types.includes("planeswalker")) return 0;
  if (def.subtypes.includes("Aura")) return 0;
  if (
    def.subtypes.includes("Equipment") &&
    !(carried && def.static.length === 0 && def.triggered.some((t) => !isOneShot(t.trigger)))
  ) {
    return 0;
  }
  const engines =
    PRICED.draw * (drawRate(def, opponents) + recoverRate(def, opponents)) +
    PRICED.value * valueRate(registry, def, opponents) +
    PRICED.token * tokenRate(registry, def, opponents);
  // A cost beside an engine is that engine's price (The One Ring's life for
  // its cards), and alone a drawback.
  if (!keepsWorking && engines === 0) return 0;
  const priced = engines + PRICED.mana * (manaPerTurn(def) + reductionPerTurn(def));
  return Math.max(0, manaValue(parseManaCost(def.manaCost)) + STANDING_BASE - priced);
}

/** What a permanent makes once its last counter is gone, for a permanent
 * whose own ability takes them off: {@link longProjectOf}. */
interface LongProject {
  readonly counter: string;
  /** The counters it enters with. */
  readonly of: number;
  /** The creature it makes at the end, in points (`DEFAULT_WEIGHTS`' 2.5 a
   * creature and half a point each of power and toughness). */
  readonly worth: number;
}

const projectByDef = new WeakMap<CardDefinition, LongProject | null>();

/** Dark Depths: "{3}: Remove an ice counter", "When this has no ice counters
 * on it, sacrifice it. If you do, create" a 20/20. */
function longProjectOf(registry: CardRegistry, def: CardDefinition): LongProject | null {
  const known = projectByDef.get(def);
  if (known !== undefined) return known;
  let found: LongProject | null = null;
  for (const ability of def.triggered) {
    const trigger = ability.trigger as {
      readonly on?: unknown;
      readonly state?: { readonly kind?: unknown; readonly counter?: unknown; readonly compare?: { readonly op?: unknown; readonly n?: unknown } };
    };
    const when = trigger.on === "state" && trigger.state?.kind === "self-counters" ? trigger.state : undefined;
    if (when === undefined || when.compare?.op !== "eq" || when.compare.n !== 0 || typeof when.counter !== "string") continue;
    const counter = when.counter;
    const takesOff = def.activated.some((a) => a.effect?.kind === "remove-counter" && a.effect.target === "source" && a.effect.counter === counter);
    const enters = def.static
      .map((s) => s.replacement as { readonly event?: unknown; readonly counters?: { readonly kind?: unknown; readonly amount?: unknown } } | undefined)
      .find((r) => r?.event === "enters-battlefield" && r.counters?.kind === counter)?.counters?.amount;
    const effect = ability.effect as { readonly kind?: unknown; readonly then?: { readonly kind?: unknown; readonly token?: unknown } } | null;
    const token = effect?.kind === "sacrifice-source" && effect.then?.kind === "create-token" ? effect.then.token : undefined;
    if (!takesOff || typeof enters !== "number" || enters <= 0 || typeof token !== "string" || !registry.has(token)) continue;
    const body = registry.get(token);
    if (typeof body.power !== "number" || typeof body.toughness !== "number") continue;
    found = { counter, of: enters, worth: 2.5 + (body.power + body.toughness) / 2 };
  }
  projectByDef.set(def, found);
  return found;
}

/** How much of its {@link longProjectOf} a permanent has behind it, in
 * points: each counter off is its share of the creature at the end. Without
 * it a counter off was a tie with passing, and idle mana stayed idle (the
 * ability census, 2026-12-16). */
function projectProgress(registry: CardRegistry, def: CardDefinition, object: GameObject): number {
  const project = longProjectOf(registry, def);
  if (project === null) return 0;
  const left = Math.min(project.of, object.counters[project.counter] ?? 0);
  return project.worth * (1 - left / project.of);
}

/** The card types a regeneration target word reaches among our own
 * permanents (`guardsAnother`); empty for any permanent. A word for an
 * opponent's permanent isn't here. */
const GUARDED_TYPES: Readonly<Record<string, readonly CardDefinition["types"][number][]>> = {
  creature: ["creature"],
  "creature-you-control": ["creature"],
  artifact: ["artifact"],
  enchantment: ["enchantment"],
  "artifact-or-creature": ["artifact", "creature"],
  "artifact-or-enchantment": ["artifact", "enchantment"],
  "creature-or-enchantment": ["creature", "enchantment"],
  permanent: [],
  "nonland-permanent": [],
};

/**
 * Whether noncreature permanent `id` (`def`) can regenerate another
 * permanent of `player`'s worth keeping — a nonland, nontoken one of mana
 * value 1 or more — through an activated ability aimed at it (Welding Jar's
 * "Sacrifice this artifact: Regenerate target artifact", Jhoira's Toolbox,
 * Loxodon Mender). Such a permanent is worth more on the battlefield than in
 * hand only while it has something to protect: before that it only waits for
 * a wipe. Without it a {0} Welding Jar scored exactly as much on the
 * battlefield as in hand (`otherPermanents` against `hand`), and the tie went
 * to passing for three turns with Lost Jitte, Kusari-Gama and Mithril Coat out
 * (a live game, TPGJ6-2, 2026-11-22). The user's call: cast it when there's
 * stuff to protect, not earlier.
 */
const answersAttackersMemo = new WeakMap<CardDefinition, boolean>();

/** The steps of a turn once its combat is over. */
const AFTER_COMBAT: ReadonlySet<string> = new Set(["postcombat-main", "end", "cleanup"]);

/**
 * Whether `def` has an ability that **taps it to answer an attacking
 * creature** — a `{T}` cost, at instant speed, its first target an attacking
 * creature and nothing else (Maze of Ith's "untap target attacking creature;
 * prevent all combat damage dealt to and by it", Kor Haven, Mystifying Maze).
 * Such a permanent does its work untapped on other players' turns
 * (`PlayerFeatures.shields`).
 */
function answersAttackers(def: CardDefinition): boolean {
  let known = answersAttackersMemo.get(def);
  if (known === undefined) {
    known = def.activated.some((a) => {
      if (a.cost.tap !== true || a.sorcerySpeed === true || isManaAbility(a)) return false;
      const spec = a.targets?.[0] as { readonly kind?: unknown; readonly filter?: { readonly attacking?: unknown } } | string | undefined;
      return typeof spec === "object" && spec.kind === "permanent" && spec.filter?.attacking === true;
    });
    answersAttackersMemo.set(def, known);
  }
  return known;
}

function guardsAnother(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  def: CardDefinition,
  player: PlayerId,
): boolean {
  const specs = def.activated.flatMap((a) => {
    const effect = a.effect as EffectSpec | null | undefined;
    if (effect?.kind !== "regenerate" || effect.target !== 0) return [];
    const spec = a.targets?.[0];
    return spec === undefined ? [] : [spec];
  });
  if (specs.length === 0) return false;
  for (const other of state.zones.shared.battlefield) {
    if (other === id) continue;
    const object = state.objects[other];
    if (object === undefined || object.controller !== player || object.isToken === true) continue;
    const c = computeCharacteristics(state, registry, other);
    if (c.types.includes("land") || manaValueOf(registry, printedCardName(object)) < 1) continue;
    for (const spec of specs) {
      if (typeof spec === "string") {
        const types = GUARDED_TYPES[spec];
        if (types !== undefined && (types.length === 0 || types.some((t) => c.types.includes(t)))) return true;
      } else if (spec.kind === "permanent" && matchesFilter(state, registry, other, spec.filter ?? {}, { you: player, source: id })) {
        return true;
      }
    }
  }
  return false;
}

/**
 * What `def`'s engine scores once it is on the battlefield, in points beside
 * its body: its draw, value and token rates at the shipped weights
 * (`PRICED`), and for a noncreature permanent the standing floor under them
 * (`standingWorth`). What a card in hand is read as an engine by
 * (`hand-worth.ts`): never the mana a rock makes, which the hand's reach
 * already wants, nor a track record, which a card in hand has none of.
 */
export function engineWorthDeployed(registry: CardRegistry, def: CardDefinition, opponents: number): number {
  const rates =
    PRICED.draw * (drawRate(def, opponents) + recoverRate(def, opponents)) +
    PRICED.value * valueRate(registry, def, opponents) +
    PRICED.token * tokenRate(registry, def, opponents);
  return def.types.includes("creature") ? rates : rates + standingWorth(registry, def, opponents);
}

/** What an instant or sorcery that removes a creature or counters a spell is
 * worth to keep, in the points {@link engineWorthDeployed} counts in: a
 * point and a half, which reads as 1.3 of a card (`hand-worth.ts`) — over
 * the fifth land and an average card, under an engine. */
const INTERACTION_KEPT = 1.5;

/**
 * What `def` is worth keeping in hand for, in points beside an average card:
 * a permanent's engine ({@link engineWorthDeployed}), and for an instant or
 * sorcery, {@link INTERACTION_KEPT} if it is removal or a counterspell
 * (`isRemoval`, `isAnswer`: the cards `earlyRemoval` and `answers` hold
 * back). What a discard is chosen by ({@link withHandReadForKeeps}): read as
 * an average card, Fierce Guardianship went ahead of a vanilla 2/2.
 */
export function worthKeeping(registry: CardRegistry, def: CardDefinition, opponents: number): number {
  if (def.types.includes("instant") || def.types.includes("sorcery")) {
    return isRemoval(def) || isAnswer(def) ? INTERACTION_KEPT : 0;
  }
  return engineWorthDeployed(registry, def, opponents);
}

/** Whether `handQuality` is being read for what to keep — see
 * {@link withHandReadForKeeps}. */
let handReadForKeeps = false;

/** What `player`'s cards are kept for, while the hand is read for that. */
function keepsNow(state: GameState, registry: CardRegistry, player: PlayerId): KeepWorth | undefined {
  if (!handReadForKeeps) return undefined;
  const opponents = state.turnOrder.filter((p) => p !== player && !state.players[p].hasLost).length;
  return (def) => worthKeeping(registry, def, opponents);
}

/**
 * Run `decide` — a bot choosing which of its cards to discard, or to leave on
 * top of its library — with the
 * hand read for what to keep (`hand-worth.ts`): an engine for what it does
 * once it is out, the next land for what it casts. Module state, like
 * {@link withTrackRecordEvidence}: the search's rollouts evaluate inside
 * `decide`, and the engine is synchronous, so one decision is under way at a
 * time. Outside it the evaluation reads the hand as it always has.
 */
export function withHandReadForKeeps<T>(decide: () => T): T {
  const was = handReadForKeeps;
  handReadForKeeps = true;
  try {
    return decide();
  } finally {
    handReadForKeeps = was;
  }
}

/**
 * The decision a bot is making, as the `libraryTop` feature reads it — see
 * {@link withLibraryTop}.
 */
export interface LibraryTop {
  readonly player: PlayerId;
  /** The run of cards from the top whose places the seat knows
   * (`seat-memory.ts`'s `knownEnds`: scried, put back, a top card in sight). */
  readonly known: ReadonlySet<ObjectId>;
  /** Each card then in the library, with its `zoneChangeCount`: a card whose
   * count has moved since left the library in a line we played (drawn and
   * put back, found by a tutor) and is known where it lies now. */
  readonly stints: ReadonlyMap<ObjectId, number>;
  /** The event sequence number as the decision began: a `library-shuffled`
   * of this library after it means every remembered place is gone. */
  readonly since: number;
  /** The quality (`hand-worth.ts`) of an average card of the rest of the
   * library as the decision began — what a draw the seat can't name is
   * worth — read in `state` (whose hand says what a land is worth: the next
   * land drop, or one behind a land in hand) with `lands` lands in play and
   * `landsWanted` wanted. Kept per reading. */
  readonly average: (state: GameState, lands: number, landsWanted: number) => number;
}

/** The decision under way's {@link LibraryTop}, if any. */
let libraryTop: LibraryTop | null = null;

/**
 * Run `decide` — one of the bot's own decisions — with `context` read by the
 * `libraryTop` feature. Module state, like {@link withTrackRecordEvidence},
 * and the outermost call wins.
 */
export function withLibraryTop<T>(context: LibraryTop | null, decide: () => T): T {
  if (libraryTop !== null || context === null) return decide();
  libraryTop = context;
  try {
    return decide();
  } finally {
    libraryTop = null;
  }
}

/** How much each of the top cards counts, from the top: the next draw is
 * next turn's card (or this turn's, past which it is in the hand), the ones
 * under it later and less surely. */
const LIBRARY_TOP_SHARE = [0.75, 0.5, 0.25] as const;

/** From how many lands on a mana rock that can be cashed in for a card counts
 * at {@link ROCK_SPENT} of itself: Mind Stone sat beside thirteen lands and an
 * empty hand (the ability census, 2026-12-16). */
const ROCK_SPENT_AT = 11;
const ROCK_SPENT = 0.3;

/**
 * What each card looked at on top of our own library is worth, in cards, up to
 * {@link LOOKS_MOST} of them: the next draws chosen a little. Which cards they
 * are is a guess no line may count on, so Crystal Ball, Castle Vantress and
 * Sensei's Divining Top came to exactly nothing, and a tie is passed (the
 * ability census, 2026-12-16). Under any play that does something.
 */
const LOOKED_AT = 0.12;
const LOOKS_MOST = 3;

/** The cards `player` has looked at in this line that the seat didn't know as
 * the decision began: a look at what it knows already is worth nothing. */
function looksWorth(state: GameState, player: PlayerId): number {
  const context = libraryTop;
  if (context === null || context.player !== player) return 0;
  let looked = 0;
  for (const event of state.eventLog) {
    if (event.seq <= context.since) continue;
    if (event.type === "scried" && event.player === player) looked = Math.max(looked, event.looked);
    // Put back in any order (Sensei's Divining Top); one card is a tutor's find.
    else if (event.type === "cards-chosen-from-zone" && event.player === player && event.to === "library-top" && event.objects.length > 1) {
      looked = Math.max(looked, event.objects.length);
    }
    // One drawn since is in the hand, and counted there (Read the Bones).
    else if (event.type === "card-drawn" && event.player === player) looked = Math.max(0, looked - 1);
  }
  return LOOKED_AT * Math.max(0, Math.min(LOOKS_MOST, looked) - context.known.size);
}

/**
 * How far a known top card's quality must be from the average draw before
 * it counts, and is counted only past: closer than this, `hand-worth.ts`
 * can't tell them apart. It reads a creature with an ability as exactly
 * average whatever the ability, and a land as 1.25 while the hand holds none
 * and the board wants more, which lifts the average of a library of lands
 * and spells over 1. Without it a scry bottomed Multani, Yavimaya's Avatar
 * and Archmage Emeritus with six lands in play for a chance at a seventh
 * (`bot:diff`, 2026-11-24).
 */
const LIBRARY_TOP_MARGIN = 0.2;

/**
 * The `libraryTop` feature: how far the cards on top of `player`'s library
 * that the seat knows are above or below an average card of the rest of it,
 * in cards, each counted by {@link LIBRARY_TOP_SHARE}. The cards on top were
 * worth nothing to the evaluation: Sylvan Library's free look at two more
 * cards (keep the best, the other two back on top) scored exactly as
 * declining it, a tutor to the top of the library as a card thrown away, and
 * every answer of a scry tied unless the draw came inside the rollout.
 *
 * A card counts when it is one the seat knew of where the decision began,
 * or one that has left the library and come back since (its
 * `zoneChangeCount` moved): put back from the hand, found and put on top.
 * Read from the top, stopping at the first card the seat can't name, which
 * is worth an average card exactly, as is every one under it. A shuffle in
 * the line forgets what was known before it: a remembered card lying under
 * one the seat can't name means the library was shuffled, and only the
 * cards moved since are read.
 *
 * Not every top card, read as the planning state dealt it (tried first,
 * 2026-11-24): a card the seat can't name is a sample there, and one sample
 * a decision made a scry's answer turn on the card dealt under the one
 * looked at, and Sylvan Library's on whether the Forests dealt to the top
 * were wanted.
 */
export function libraryTopWorth(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  lands: number,
  landsWanted: number,
): number {
  const context = libraryTop;
  if (context === null || context.player !== player) return 0;
  const library = state.zones.perPlayer[player]?.library ?? [];
  if (library.length === 0) return 0;
  const moved = (id: ObjectId): boolean => context.stints.get(id) !== (state.objects[id]?.zoneChangeCount ?? 0);
  const remembered = (id: ObjectId): boolean => context.known.has(id) && !moved(id);
  const run = (trustMemory: boolean): number => {
    let n = 0;
    while (n < library.length && (moved(library[n]) || (trustMemory && remembered(library[n])))) n += 1;
    return n;
  };
  // Shuffled in the line, the library's remembered places are gone, though
  // a remembered card may still lie just under the top by chance: Worldly
  // Tutor's "shuffle and put that card on top" left the Grizzly Bears the
  // seat had seen second, the pair read as a known top run (a deal of
  // 2026-11-25, `withHiddenCards`). The test after it catches only a
  // remembered card lying under one the seat can't name.
  const shuffled = state.eventLog.some(
    (event) => event.type === "library-shuffled" && event.player === player && event.seq > context.since,
  );
  let top = run(!shuffled);
  if (library.slice(top).some(remembered)) top = run(false);
  if (top === 0) return 0;
  const average = context.average(state, lands, landsWanted);
  const quality = qualityIfAdded(state, registry, player, lands, landsWanted, keepsNow(state, registry, player));
  let worth = 0;
  for (let i = 0; i < Math.min(top, LIBRARY_TOP_SHARE.length); i += 1) {
    const off = quality(library[i]) - average;
    worth += LIBRARY_TOP_SHARE[i] * Math.sign(off) * Math.max(0, Math.abs(off) - LIBRARY_TOP_MARGIN);
  }
  return worth;
}

/**
 * The {@link LibraryTop} of `player`'s library in `state`, the position a
 * decision begins in, given the run of `known` cards from its top.
 */
export function libraryTopOf(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  known: readonly ObjectId[],
): LibraryTop {
  const all = state.zones.perPlayer[player]?.library ?? [];
  const knownSet = new Set(known);
  const stints = new Map(all.map((id) => [id, state.objects[id]?.zoneChangeCount ?? 0] as const));
  const library = all.filter((id) => !knownSet.has(id));
  const isLand = (at: GameState, id: ObjectId): boolean => {
    const object = at.objects[id];
    return object !== undefined && registry.has(object.cardName) && landFaces(registry, registry.get(object.cardName)).length > 0;
  };
  const averages = new Map<string, number>();
  return {
    player,
    known: knownSet,
    stints,
    since: state.eventSeq,
    average: (at, lands, landsWanted) => {
      // A card's quality reads the hand only for whether a land is already
      // in it (`hand-worth.ts`'s `landsAhead`), so that is all the key needs.
      const landInHand = (at.zones.perPlayer[player]?.hand ?? []).some((id) => isLand(at, id));
      const key = `${lands}:${landsWanted}:${landInHand}`;
      const seen = averages.get(key);
      if (seen !== undefined) return seen;
      const cards = library.filter((id) => at.objects[id] !== undefined);
      const quality = qualityIfAdded(at, registry, player, lands, landsWanted, keepsNow(at, registry, player));
      const total = cards.reduce((sum, id) => sum + quality(id), 0);
      const average = cards.length === 0 ? 1 : total / cards.length;
      averages.set(key, average);
      return average;
    },
  };
}

/** The most a permanent's track record is credited a round, as for
 * {@link DRAW_RATE_CAP}: one that has drawn a hand in a turn shouldn't
 * outweigh the board. */
const TRACK_RECORD_CAP = 3;

/** The real position a decision is being made in, while a bot is making
 * one — see {@link withTrackRecordEvidence}. */
let evidence: GameState | null = null;

/**
 * Run `decide` with every track record read off `root`, the position the bot
 * is actually deciding in, rather than off whichever position its search is
 * scoring. A rollout that plays into the next turn makes the damage it only
 * simulated a "settled" turn of the tally, and Ob Nixilis, the Fallen's
 * controller turned down its drain because the line where it didn't grow
 * happened to simulate a hit. The outermost call wins: a search nested in a
 * rollout is still judged by the real board, not by the rollout's.
 */
export function withTrackRecordEvidence<T>(root: GameState, decide: () => T): T {
  if (evidence !== null) return decide();
  evidence = root;
  try {
    return decide();
  } finally {
    evidence = null;
  }
}

/**
 * The permanent of the real board that `id`, new in this line, stands in for:
 * one of the same card under the same controller that has left since. Saw in
 * Half on an opponent's Nekusar, the Mindrazer left its controller a smaller
 * copy with every ability it had, and its record was counted as gone with it
 * (47 points played on, the top decks' average lists, 2026-12-16).
 */
function replacedBy(state: GameState, real: GameState, id: ObjectId): GameObject | undefined {
  const made = state.objects[id];
  // A token only, for a card: a stack's tokens sent to attack are new objects too.
  if (made?.isToken !== true) return undefined;
  const name = rulesTextName(made);
  for (const was of real.zones.shared.battlefield) {
    const object = real.objects[was];
    if (object?.controller !== made.controller || object.isToken || rulesTextName(object) !== name) continue;
    if (state.objects[was]?.zone !== "battlefield") return object;
  }
  return undefined;
}

/**
 * What a permanent has shown it does, a round, past what its printed
 * abilities already say: the cards its controller drew off it beyond
 * {@link drawRate}, and the life it took from opponents (damage, or a drain
 * like Ob Nixilis, the Fallen's) at a card per {@link LIFE_PER_CARD}, over the rounds it has been on the battlefield
 * before this turn (`GameObject.tally`, public, as `settledTally` reads it). The printed rates price an engine from the
 * turn it lands; this is the evidence for one they can't read — a creature
 * wearing the equipment, one that connects every turn, a draw a static
 * grants it. 0 for one that has done neither.
 */
export function trackRecordOf(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  opponents: number,
): number {
  // The record as of the real board while a bot decides (a position its
  // search reached may have played on into later turns), and only turns
  // already over on it: a creature connecting in a combat being weighed
  // mustn't add to the evidence it's weighed by, or its damage would count
  // twice (in the life it costs, and again here). Nothing for one that
  // arrived this turn, or one not there in the real game.
  const real = evidence ?? state;
  const object = real.objects[id] ?? (evidence === null ? undefined : replacedBy(state, evidence, id));
  if (object === undefined || object.tally === undefined || object.zone !== "battlefield") return 0;
  const now = real.turn.number;
  const turns = now - (object.enteredBattlefieldOnTurn ?? now);
  if (turns <= 0) return 0;
  const tally = settledTally(object, now);
  // Rounds of the table it has been here for, at least one.
  const rounds = Math.max(1, turns / Math.max(1, opponents + 1));
  const name = rulesTextName(object);
  const def = registry.has(name) ? registry.get(name) : undefined;
  const arrivals = arrivalsUnder(real, registry, object.controller);
  const printed = def === undefined ? 0 : drawRateOf(real, registry, object.id, def, opponents, arrivals);
  const extraDraws = Math.max(0, tally.cardsDrawn - printed * rounds);
  // Less the drain its text already says it does, which `valueEngines` counts.
  const printedLife = def === undefined ? 0 : drainRate(registry, def, opponents, arrivals);
  const life = Math.max(0, tally.lifeTaken - printedLife * rounds) / LIFE_PER_CARD;
  // Less than a card's worth isn't a record: one hit for 2 is a creature
  // doing what its power says, and a search that plays on past the turn
  // would otherwise credit the hits it only simulated.
  if (extraDraws + life < 1) return 0;
  return Math.min(TRACK_RECORD_CAP, (extraDraws + life) / rounds);
}

/**
 * How much of an engine a permanent is, in cards a round — its printed draw
 * rate, half its token rate (a token is about half a card, as `tokenEngines`
 * is weighted against `drawEngines`) and its track record — for ranking
 * targets (`bot/eval-bot.ts`'s `aimOffer`). The evaluation weighs the same
 * three with its own weights; this only has to put an engine among the
 * options the search gets to.
 */
export function engineScore(state: GameState, registry: CardRegistry, id: ObjectId): number {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return 0;
  const opponents = state.turnOrder.filter((p) => p !== object.controller && !state.players[p].hasLost).length;
  const name = rulesTextName(object);
  if (!registry.has(name)) return 0;
  const def = registry.get(name);
  const arrivals = arrivalsUnder(evidence ?? state, registry, object.controller);
  return (
    drawRateOf(state, registry, id, def, opponents, arrivals) +
    recoverRate(def, opponents, arrivals) +
    tokenRate(registry, def, opponents, arrivals) / 2 +
    valueRate(registry, def, opponents, arrivals) +
    // Mana its triggers add every turn, at the evaluation's own rate of
    // exchange (`nonlandMana` 1 a mana, `drawEngines` 4 a card): Karolina
    // Dean's five is a card and a quarter a round, so an instant doesn't
    // wait a turn of it out. Not a tap ability's: a mana creature stays a
    // body to removal (the removal review, 2026-12-19).
    turnTriggerMana(def) / MANA_PER_ENGINE_CARD +
    Math.min(AGAIN_CAP, damageAgainBy(state, registry, id) / LIFE_PER_CARD) +
    trackRecordOf(state, registry, id, opponents)
  );
}

/** Whether `def` earns for its controller on the other players' turns as well
 * as its own: a trigger on what an opponent does (Consecrated Sphinx), or on
 * anyone's spells, draws or steps. One on its controller's upkeep, attacks or
 * spells earns nothing until that player's turn comes round. */
export function earnsOnEveryTurn(def: CardDefinition): boolean {
  return def.triggered.some((t) => {
    const { on, who, attackingYou } = t.trigger as { readonly on: string; readonly who?: unknown; readonly attackingYou?: unknown };
    if (isOneShot(t.trigger)) return false;
    return (who === "opponent" && attackingYou !== true) || (who === "any" && (on === "cast-spell" || on === "draws" || on === "step-begins"));
  });
}

/** Mana a turn that counts as a card a round of engine (`engineScore`). */
const MANA_PER_ENGINE_CARD = 4;

/**
 * One player's raw feature vector.
 *
 * `isMe` gates the terms that are hidden information: `handManaValue` reads
 * the *contents* of a hand, which only its owner may score. (The bot does in
 * fact have access to every hand — see "Known: the bot cheats" in the plan —
 * but scoring an opponent's hand contents would make the evaluation depend on
 * the cheat rather than merely tolerate it.)
 *
 * `landCap` is where lands stop paying full value and spill into
 * `extraLands`; it's a hyperparameter of the encoding, not a coefficient.
 */
export function playerFeatures(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  isMe: boolean,
  landCap: number,
): PlayerFeatures {
  // Pure read over one simulated state — cache the characteristics folds for
  // the scan (a no-op when a caller already holds a region open).
  return withComputedCache(() =>
    playerFeaturesUncached(state, registry, player, isMe, landCap),
    state,
  );
}

/**
 * How many of each of our untapped creatures (a token stack's, one by one)
 * would hold off an attack next turn: each can block a creature an opponent
 * could attack us with and kill it or survive it. A 2/2 kept home against
 * 3/3s can only chump, which the crackback check already prices where it
 * matters (lethal), and one kept home against no attacker at all blocks
 * nothing. Counted in full, they made tapping any creature to attack cost
 * `untappedCreatures`, and at three or four players chip damage to one of
 * several opponents scores less than that: v2 never swung a lone 2/2 even at
 * an empty table ("attacks the open player, not one with a blocker").
 *
 * Blockers too small to hold one off alone hold one off together — two 1/1s
 * kill a 2/2 between them — so each attacker takes one gang of them, the
 * fewest that kill it, biggest first. Opponents attack on their own turns,
 * and blocking taps nothing, so the gangs only have to cover the one
 * opponent who takes the most of them. Without the gangs a stack of
 * 1/1s deterred nothing against a table of 2/2s, and a bot sent eight of
 * thirteen past a planeswalker they had already killed instead of keeping
 * them home (reported from a live game, 2026-10-05).
 */
/**
 * Whether a permanent read by its rules text `name` is a copier that entered
 * as itself: a `copyOnEnter` card with no other ability or keyword (Copy
 * Enchantment, Copy Artifact, Sculpting Steel, Mirrormade). One that copied
 * something reads by the copied card's name, so this is false for it.
 */
export function blankCopier(registry: CardRegistry, name: string): boolean {
  if (!registry.has(name)) return false;
  const def = registry.get(name);
  return (
    def.copyOnEnter !== null &&
    def.activated.length === 0 &&
    def.triggered.length === 0 &&
    def.static.length === 0 &&
    def.keywords.length === 0
  );
}

function deterringBlockers(state: GameState, registry: CardRegistry, player: PlayerId): Map<ObjectId, number> {
  const out = new Map<ObjectId, number>();
  const mine = combatCreatures(state, registry, player, true);
  if (mine.length === 0) return out;
  const attackersOf = new Map(
    state.turnOrder
      .filter((q) => q !== player && !state.players[q].hasLost)
      .map((q) => [
        q,
        combatCreatures(state, registry, q, false).filter(
          (a) => a.canAttack && playersAttackableNextTurn(state, registry, a.id).includes(player),
        ),
      ]),
  );
  const attackers = [...attackersOf.values()].flat();
  const deter = (blocker: CombatCreature): void => {
    out.set(blocker.id, (out.get(blocker.id) ?? 0) + 1);
  };
  const small: CombatCreature[] = [];
  for (const blocker of mine) {
    const holds = attackers.some(
      (attacker) => canBlock(blocker, attacker) && (killsAlone(blocker, attacker) || !killsAlone(attacker, blocker)),
    );
    if (holds) deter(blocker);
    else if (blocker.damage > 0) small.push(blocker);
  }
  small.sort((a, b) => b.damage - a.damage);
  // The gangs `opponent`'s attackers would take, smallest attacker first.
  const gangsAgainst = (opponent: readonly CombatCreature[]): CombatCreature[] => {
    const left = [...small];
    const taken: CombatCreature[] = [];
    for (const attacker of [...opponent].sort((a, b) => a.lethal - b.lethal)) {
      // No gang's damage kills one that is indestructible.
      if (attacker.keywords.has("indestructible")) continue;
      const gang: CombatCreature[] = [];
      let damage = 0;
      for (const blocker of left) {
        if (damage >= attacker.lethal) break;
        if (!canBlock(blocker, attacker)) continue;
        gang.push(blocker);
        damage += blocker.damage;
      }
      if (gang.length < 2 || damage < attacker.lethal) continue;
      for (const blocker of gang) left.splice(left.indexOf(blocker), 1);
      taken.push(...gang);
    }
    return taken;
  };
  let most: CombatCreature[] = [];
  for (const opponent of attackersOf.values()) {
    const taken = gangsAgainst(opponent);
    if (taken.length > most.length) most = taken;
  }
  for (const blocker of most) deter(blocker);
  return out;
}

/** Whether `player`'s untapped creatures that would hold off an attack next
 * turn (`deterringBlockers`) are more than any one opponent could attack them
 * with: one for each, and one to spare for what they may still cast. With none
 * to spare a point of damage cost 1.7 ± 0.6 points of win chance (GKZ5Q-1 turn
 * 8, 2026-12-28): Zur the Enchanter came down with haste past the flier that
 * had dealt it. */
export function coversEveryAttacker(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return withComputedCache(() => {
    const guards = [...deterringBlockers(state, registry, player).values()].reduce((sum, n) => sum + n, 0);
    return state.turnOrder.every((q) => {
      if (q === player || state.players[q].hasLost) return true;
      const attackers = combatCreatures(state, registry, q, false).filter(
        (a) => a.canAttack && playersAttackableNextTurn(state, registry, a.id).includes(player),
      );
      return attackers.length < guards;
    });
  }, state);
}

/** The life a rad counter counts as already lost: less than the one it will
 * take, which is turns away. */
const RAD_LIFE = 0.75;

/** What a player has built up that no permanent of theirs shows, in counters
 * (`EvalWeights.counters`, half a point each): two an experience counter and
 * two a time the Ring has tempted them, up to its four abilities (rule
 * 701.54c); one a speed; three the city's blessing. All of it was worth
 * nothing, so "the Ring tempts you" read as no effect at all. */
function playerProgress(p: GameState["players"][PlayerId]): number {
  return (
    2 * (p.counters.experience ?? 0) +
    2 * Math.min(4, p.ringTemptations ?? 0) +
    (p.speed ?? 0) +
    (p.citysBlessing === true ? 3 : 0)
  );
}

function playerFeaturesUncached(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  isMe: boolean,
  landCap: number,
): PlayerFeatures {
  const p = state.players[player];
  const zones = state.zones.perPlayer[player];

  let creatures = 0;
  let power = 0;
  let toughness = 0;
  let evasivePower = 0;
  let combatKeywords = 0;
  let untappedCreatures = 0;
  let landCount = 0;
  let untappedMana = 0;
  // The creatures to expect under this player, off the real board.
  const arrivals = arrivalsUnder(evidence ?? state, registry, player);
  let otherPermanents = 0;
  let guards = 0;
  let shieldsHeld = 0;
  // A tapped permanent of ours untaps before anyone attacks again once the
  // player before us is past their combat: used on their attack, it cost
  // nothing it would have done later. Under `readAsOf` (a swing back's far
  // end) the turn and the tapping are the earlier state's: nobody answers an
  // attack in a swing back, so a shield spent before it isn't given back for
  // untapping at the end of the very turns it was for.
  const shieldClock = readAs ?? state;
  const seats = shieldClock.turnOrder.filter((p) => !shieldClock.players[p].hasLost);
  const mySeat = seats.indexOf(player);
  const untapsInTime =
    mySeat >= 0 &&
    seats.length > 1 &&
    shieldClock.turnOrder[shieldClock.turn.activePlayerIndex] === seats[(mySeat - 1 + seats.length) % seats.length] &&
    AFTER_COMBAT.has(shieldClock.turn.step);
  let permanentManaValue = 0;
  let loyalty = 0;
  let planeswalkers = 0;
  let counters = 0;
  let nonlandMana = 0;
  /** Of `nonlandMana`, the part of tapped permanents' mana that doesn't count
   * while they don't untap by themselves (`stuckManaShare`). */
  let stuckMana = 0;
  let broughtIn = 0;
  let drawPunishing = 0;
  const spentRocks: { readonly count: number; readonly manaValue: number }[] = [];
  let drawEngines = 0;
  let tokenEngines = 0;
  let valueEngines = 0;
  /** How many times more each of ours attacks in a turn of ours, and the
   * damage that deals again (`bot/attack-again.ts`). */
  const again = attacksAgain(state, registry, player);
  let dealtAgain = 0;
  /** The nearest of our permanents to ending the game for the others
   * (`winAheadOf`), or a second cast that would. */
  let winAhead = secondCastAhead(state, registry, player, isMe);
  let standingEffects = 0;
  /** `standingWorth` of our permanents that double everyone's damage alike:
   * added to `standingEffects` by how far our damage outweighs what comes
   * at us (below), not in full. */
  let symmetricWorth = 0;
  const times = damageTimes(state, registry);
  let trackRecord = 0;
  const opponents = state.turnOrder.filter((p) => p !== player && !state.players[p].hasLost).length;
  let commanderOnBoard = 0;
  let idlePower = 0;
  let smallTokens = 0;
  /** Noncreature tokens by name — see `TOKEN_CAP` — and whether they're
   * one-shot resources (`isResourceToken`). */
  const tokenPiles = new Map<string, { count: number; resource: boolean }>();
  /** Our permanents' "you may play … from your graveyard" in force. */
  const graveyardPlays: GraveyardPlay[] = [];
  // Our own blockers count only where one would hold an attack off.
  const deterring = isMe ? deterringBlockers(state, registry, player) : null;
  // A creature of the player's to wear an Equipment (`standingWorth`).
  const carrier = state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    return object !== undefined && object.controller === player && computeCharacteristics(state, registry, id).types.includes("creature");
  });

  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined) continue;
    // A creature handed round the table (`handedRound`: Slicer, Alexios) is
    // its owner's, whoever holds it this turn: it comes back, and it never
    // attacks them. Counted as the holder's, a borrowed Alexios was an 11/11
    // of our own, and Stroke of Midnight stayed in hand while it went on to
    // kill us (a kept live game, D75RS-7 turn 23, 2026-11-22).
    if ((handedRound(registry, rulesTextName(object)) ? object.owner : object.controller) !== player) continue;
    // Gone at the next end step (mobilize's Warriors, blitz, unearth, a
    // Lightning Rager, Sneak Attack's creature — `goneAtEndStep`): what
    // it does in a simulated combat shows in life totals, and as a body it's
    // worth nothing past this turn — counted, Zurgo's attack scored +5.5
    // where it's worth about +2 (the Mardu autopsy).
    if (goneAtEndStep(state, registry, object)) continue;
    // One object can stand in for many token copies — see "Token stacking" in
    // docs/architecture/engine.md. A stack of twenty Saprolings is twenty creatures, not one.
    const c = computeCharacteristics(state, registry, id);
    const isCreature = c.types.includes("creature");
    const isLand = c.types.includes("land");
    // One about to leave by itself (a Saga's last chapters, vanishing) is a
    // part of one that stays, in everything it is counted for.
    const n = (object.stackCount ?? 1) * (isLand ? 1 : lastingShare(state, registry, object));

    if (isCreature) {
      creatures += n;
      // The damage it would deal in combat, which is its power except under
      // Doran, the Siege Tower and the like — what these two terms measure.
      const damage = combatDamageOf(c);
      power += damage * n;
      if (again !== null) dealtAgain += Math.max(0, damage) * (again.get(id) ?? 0) * n;
      // Capped: a wall's toughness past anything on the table that could
      // hit it blocks no better. Uncapped, Tree of Redemption's swap of 40
      // life for a 0/40 scored as a gain (a live capture, 2026-10-04). What
      // the damage that kills it is (`lethalDamageOf`): its toughness, or its
      // power under Zilortha, Strength Incarnate.
      toughness += Math.min(lethalDamageOf(c), TOUGHNESS_CAP) * n;
      if (count(c, EVASION) > 0) evasivePower += damage * n;
      // A 1/1 token: `creatures` prices every body alike, so before this one
      // outweighed two cards and v2 wouldn't Skullclamp it or feed it to
      // Deadly Dispute. Tokens only — a 1/1 card (Sakura-Tribe Elder) usually
      // does something besides.
      if (object.isToken && damage <= 1 && c.toughness <= 1) smallTokens += n;
      combatKeywords += count(c, COMBAT_KEYWORDS) * n;
      // Protection is worth more on a better creature, most on a commander:
      // flat, Lightning Greaves stayed on a Goblin Engineer beside Feldon of
      // the Third Path, for nothing to move (a live game, 2026-12-14).
      if (c.keywords.has("hexproof") || c.keywords.has("shroud")) {
        combatKeywords += (GUARDED * Math.min(6, manaValueOf(registry, printedCardName(object))) + (object.isCommander ? GUARDED_COMMANDER : 0)) * n;
      }
      if (readyToBlock(state, registry, object) && !c.restrictions.has("cant-block")) {
        untappedCreatures += deterring === null ? n : Math.min(n, deterring.get(id) ?? 0);
      }
      // A creature that can't attack deals none of its power: Pacifism, a
      // defender. `power` counts it all the same — and so, before this, did
      // the bot, which is how it came to pacify its own creatures for free.
      if (
        c.restrictions.has("cant-attack") ||
        (c.keywords.has("defender") && !c.canAttackAsThoughNoDefender)
      ) {
        idlePower += damage * n;
      } else if (object.tapped) idlePower += damage * heldShare(state, registry, object) * n;
      // Ours wherever it is this turn (above), and attacking for us on every
      // other player's turn: an engine by the life it takes (`roamRate`), and
      // by what it wears (`roamHits`).
      if (handedRound(registry, rulesTextName(object))) {
        const twice = c.keywords.has("double-strike");
        valueEngines += (roamRate(damage, twice, opponents) + roamHits(state, registry, id, player, twice, opponents)) * n;
      }
    }
    // A noncreature permanent with flash that its controller's next upkeep
    // sacrifices (`goneAtOwnUpkeep`: Smoke Bomb) is no lasting permanent, and
    // cast later it would do as much: what it does meanwhile shows in what a
    // rollout saves, and nothing else is counted. Without flash (Goblin Boom
    // Keg) the main phase is the only time to cast it, so it counts as before.
    const fleeting =
      !isCreature &&
      !isLand &&
      goneAtOwnUpkeep(registry, rulesTextName(object)) &&
      registry.get(rulesTextName(object)).keywords?.includes("flash") === true;
    // A Copy Enchantment, Copy Artifact or Sculpting Steel that entered as
    // itself (nothing to copy, or declined) is a permanent with no abilities
    // at all: nothing on the board, so nothing to count. Counted, it scored
    // 3.5 against the card's 2 in hand and was cast blank (a kept live game,
    // XJUJR-1 turn 13, 2026-11-28). One that copied reads as the copy.
    // Nor one that makes mana for each counter on it, and has none: an
    // Everflowing Chalice cast for nothing.
    const texted = registry.has(rulesTextName(object)) ? registry.get(rulesTextName(object)) : undefined;
    const blank =
      !isCreature &&
      !isLand &&
      (blankCopier(registry, rulesTextName(object)) ||
        (texted !== undefined &&
          makesManaByCounters(texted) &&
          Object.values(object.counters).every((held) => (held ?? 0) === 0)));
    if (isLand) {
      landCount += n;
      // A land that taps for more than one (Ancient Tomb, Gaea's Cradle among
      // creatures) is a land and the rest of it a mana rock.
      if (texted !== undefined) nonlandMana += Math.max(0, manaPerTurnOf(state, registry, id, texted) - 1) * n;
      if (object.tapped) stuckMana += heldShare(state, registry, object) * n;
    } else if (blank) {
      // counts as nothing
    } else if (!fleeting) permanentManaValue += manaValueOf(registry, printedCardName(object)) * n;
    if (!isLand && !isCreature) {
      if (object.isToken) {
        const name = printedCardName(object);
        const pile = tokenPiles.get(name) ?? { count: 0, resource: isResourceToken(registry, name) };
        tokenPiles.set(name, { ...pile, count: pile.count + n });
      } else if (!fleeting && !blank) {
        const held = registry.has(printedCardName(object)) ? registry.get(printedCardName(object)) : undefined;
        if (held !== undefined && cashesInRock(held)) spentRocks.push({ count: n, manaValue: manaValueOf(registry, held.name) });
        otherPermanents += held !== undefined && cashesIn(held) ? n * CASH_IN_SHARE : n;
      }
    }
    const name = rulesTextName(object);
    if (registry.has(name)) graveyardPlaysInForce(state, registry, object, registry.get(name), graveyardPlays);
    // Lands too: Dark Depths.
    if (registry.has(name)) standingEffects += projectProgress(registry, registry.get(name), object) * n;
    // Maze of Ith and its kind, there for the next attack on us.
    if (registry.has(name) && answersAttackers(registry.get(name))) {
      const tapped = readAs?.objects[id]?.tapped ?? object.tapped;
      if (!tapped || untapsInTime) shieldsHeld += n;
    }
    // What its text does, read off its definition: none of it for a
    // permanent that has lost its abilities (Opportunistic Dragon's "it loses
    // all abilities", Humility). The Dragon took a Mana Vault that still
    // read as three mana a turn to its new controller (kept game MDNZC).
    const lost = !isLand && registry.has(name) && hasLostAbilities(state, registry, object);
    if (!isLand && registry.has(name) && !lost) {
      const def = registry.get(name);
      if (!isCreature && guardsAnother(state, registry, id, def, player)) guards += n;
      const made = manaPerTurnOf(state, registry, id, def);
      nonlandMana += (made + reductionPerTurn(def)) * n;
      if (object.tapped && made > 0) {
        stuckMana += made * (staysTapped(def) ? 1 - stuckManaShare(def, made) : heldShare(state, registry, object)) * n;
      }
      // Its abilities with something to run on (`ableNow`): Feldon with no
      // creature card in a graveyard makes no tokens yet.
      const able = ableNow(state, registry, id, def);
      drawEngines += (drawRateOf(state, registry, id, able, opponents, arrivals) + recoverRate(able, opponents, arrivals)) * n;
      tokenEngines += tokenRate(registry, able, opponents, arrivals) * n;
      valueEngines += valueRate(registry, able, opponents, arrivals) * n;
      drawPunishing += drawPunished(def) * n;
      // In cards, as `cardsInReach` is weighed (2 points each).
      if (isMe && isCreature) broughtIn = Math.max(broughtIn, broughtByAttack(state, registry, player, def, { body: 2.5, stat: 0.5, mana: 0.5 }) / 2);
      if (gameEnderOf(def) !== NO_ENDER) winAhead = Math.max(winAhead, winAheadOf(state, registry, object, def, p.life, isMe));
      if (!isCreature && !object.isToken && !fleeting) {
        const worth = (standingWorth(registry, able, opponents, carrier) + CLASS_LEVEL * ((object.classLevel ?? 1) - 1)) * n;
        if (multipliesEveryonesDamage(def)) symmetricWorth += worth;
        else standingEffects += worth;
      }
    }
    // What it goes on costing us, at what a drain of theirs is worth: a life
    // of ours is one of each opponent's.
    if (!isLand && registry.has(name) && !lost) {
      standingEffects -= ((PRICED.value * lifeTollOf(state, registry, registry.get(name), player) * opponents) / LIFE_PER_CARD) * n;
    }
    trackRecord += trackRecordOf(state, registry, id, opponents);
    if (object.isCommander && object.owner === player) commanderOnBoard += 1;
    if (!object.tapped && !lost && hasTapManaAbility(registry, object)) untappedMana += n;
    if (c.types.includes("planeswalker")) {
      loyalty += (object.counters.loyalty ?? 0) * n;
      planeswalkers += n;
    }
    for (const [kind, amount] of Object.entries(object.counters)) {
      // A P/T counter of any size (Wall of Roots' -0/-1) is in the P/T already.
      if (UNSCORED_COUNTERS.has(kind) || PT_COUNTER.test(kind)) continue;
      const counted = kind === "charge" && registry.has(name) ? chargeWorth(registry.get(name), amount) : amount;
      counters += counted * n;
    }
  }

  valueEngines += Math.min(AGAIN_CAP, dealtAgain / LIFE_PER_CARD);

  // Subtracted: the combat damage opponents' creatures could turn on us —
  // each counted in full when its controller attacked us within the last
  // round (`PlayerState.lastAttackedBy`), else split across the players it
  // could attack. A search scores a move at the end of the turn, when nothing
  // is attacking any more, so the attack a trailing player just made at us was
  // invisible: v2 killed the leader's Craw Wurm and took six from the one
  // swinging at it ("kills the creature attacking it, not the leader's").
  let threat = 0;
  if (isMe) {
    /** Life we can gain whenever we like, for no mana (`lifeAtWill`): read
     * as life already had. */
    const reserve = lifeAtWill(state, registry, player);
    let incoming = 0;
    /** `incoming` at its printed size, no multiplier counted. */
    let plainIncoming = 0;
    /** What each creature costs its controller to attack us, and under one,
     * the creatures that could, by controller. */
    const tax = attackTaxAt(state, registry, player);
    const taxed = new Map<
      PlayerId,
      { readonly each: number; readonly over: number; readonly scale: number; readonly count: number }[]
    >();
    const living = state.turnOrder.filter((q) => !state.players[q].hasLost);
    // Under `readAsOf`, the record and the turn it is counted back from are
    // the earlier state's.
    const attackedBy = (readAs === null ? p.lastAttackedBy : readAs.players[p.id]?.lastAttackedBy) ?? {};
    const attackedAsOf = (readAs ?? state).turn.number;
    const lostThisTurn = journalTotal(state, "life-lost", p.id, "amount");
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined) continue;
      // Handed round the table, it is a threat to everyone but its owner,
      // under whoever holds it (below).
      const roams = handedRound(registry, rulesTextName(object));
      const side = roams ? object.owner : object.controller;
      if (side === player) continue;
      if (state.players[object.controller]?.hasLost !== false || state.players[side]?.hasLost !== false) continue;
      const c = computeCharacteristics(state, registry, id);
      if (!c.types.includes("creature")) continue;
      // Who it could attack next turn, by the attack rules themselves: none
      // of it is a threat to us under our Vow of Duty, goaded by us with
      // someone else to hit, or pacified (v2 stopped casting Vow of Duty on
      // an opponent's creature, whose +2/+2 read as more threat).
      const targets = roams ? [] : playersAttackableNextTurn(state, registry, id);
      if (!roams && !targets.includes(player)) continue;
      const last = attackedBy[object.controller];
      const recent = last !== undefined && attackedAsOf - last < living.length;
      // A handed-round creature attacks on every other player's turn, at
      // someone who isn't its owner: our share of each of those attacks,
      // added up (four players: a half, a half and a third).
      const share = roams
        ? living
            .filter((holder) => holder !== player)
            .reduce((sum, holder) => {
              const at = living.filter((q) => q !== holder && q !== side).length;
              return at > 0 ? sum + 1 / at : sum;
            }, 0)
        : recent
          ? 1
          : 1 / targets.length;
      // Damage against what's left to lose — our life, or for a commander
      // what's left of its 21, whichever is nearer: a 2/2 isn't a threat to
      // someone at 38 (v2 Fireballed a Cat token over casting Phyrexian
      // Arena), and Anafenza three short of lethal commander damage
      // outweighs a bigger Craw Wurm.
      const commanderLeft = object.isCommander
        ? (COMMANDER_DAMAGE_LETHAL - (p.commanderDamageTaken[id] ?? 0)) / times(object.controller, player)
        : Infinity;
      // What this turn has taken is credited back, as far as the life above
      // `THREAT_LIFE`: at high life the damage a simulated combat deals
      // doesn't also grow the threat of what dealt it — measured after the
      // combat, each point taken at 35 cost about 20×power/life² on top of
      // `life`, and v2 chump-blocked a Craw Wurm with a Soldier token at 35
      // (the Mardu autopsy) — while at 6 going to 1 every creature on the
      // table is still lethal.
      const life = p.life + reserve + Math.min(lostThisTurn, Math.max(0, p.life - THREAT_LIFE));
      const scale = Math.min(
        MAX_THREAT_SCALE,
        THREAT_LIFE / Math.max(1, Math.min(life, commanderLeft)),
      );
      // Doubled where a damage multiplier doubles it (`damageTimes`).
      const each = combatDamageOf(c) * (1 + (attacksAgain(state, registry, side)?.get(id) ?? 0)) * share * (goneByNextCombat(state, registry, object) ? 0 : 1 - heldFromAttacking(state, registry, object));
      const over = times(object.controller, player);
      const count = object.stackCount ?? 1;
      if (tax > 0) {
        taxed.set(side, [...(taxed.get(side) ?? []), { each, over, scale, count }]);
        continue;
      }
      threat += each * count * over * scale;
      incoming += each * count * over;
      plainIncoming += each * count;
    }
    // Behind an attack tax (Ghostly Prison's {2} a creature) only as many
    // come as their controller can pay for, the hardest hitters first. Read
    // without it, the tax changed nothing the evaluation counts, and a seat
    // facing eight creatures left Ghostly Prison and Windborn Muse in hand
    // for a creature (a kept live game, 2026-11-22).
    for (const [controller, creatures] of taxed) {
      let payable = Math.floor(manaToAttackWith(state, registry, controller) / tax);
      for (const c of creatures.sort((a, b) => b.each * b.over - a.each * a.over)) {
        const count = Math.min(c.count, payable);
        if (count <= 0) break;
        payable -= count;
        threat += c.each * count * c.over * c.scale;
        incoming += c.each * count * c.over;
        plainIncoming += c.each * count;
      }
    }
    // A permanent that doubles everyone's damage is ours to want only as far
    // as we are the one dealing it: whole with nothing coming at us, nothing
    // at an even board or a worse one.
    if (symmetricWorth > 0 && power + plainIncoming > 0) {
      standingEffects += symmetricWorth * Math.max(0, (power - plainIncoming) / (power + plainIncoming));
    }
    // A permanent that pays later is worth less to someone about to be hit:
    // the floor is whole while what could come at us is under a third of our
    // life and gone when it would kill us, so a blocker is cast first then.
    // Without this, at 6 life facing a Craw Wurm v2 cast Smothering Tithe
    // over the 4/4 beside it ("casts the blocker before a tax engine").
    standingEffects *= Math.min(1, Math.max(0, (p.life - incoming) / ((p.life * 2) / 3)));
  }

  // An opponent with protection from us (rule 702.16k: Noble Heritage's
  // "you gain protection from that player") takes no damage from anything we
  // control: that share of our power has nowhere to go, like a creature that
  // can't attack. Nothing priced it, so Teval's bot took Noble Heritage's two
  // counters twice with the player it was about to kill as the price, and
  // lost to her (a live game, 2026-11-21).
  if (opponents > 0 && power > 0 && (state.playerEffects?.length ?? 0) > 0) {
    const shut = state.turnOrder.filter(
      (o) => o !== player && !state.players[o].hasLost && playerProtectedFrom(state, o, player),
    ).length;
    idlePower += (power * shut) / opponents;
  }

  let handManaValue = 0;
  // Counterspells still in hand: what they could answer later, which `hand`
  // prices like any card. v2 countered bob's Arcane Signet with its only
  // Counterspell ("saves Counterspell for a threat"), and every weight that
  // would have held it also stopped the bot casting its rocks and draw spells.
  // Only those the mana left untapped could cast, cheapest first: the deck
  // autopsies (2026-10-02) found counterspells credited in full while the bot
  // tapped out, so tapping out looked free and they rotted in hand (Grave
  // Danger cast two in 53 games and ended 18 holding one).
  let answers = 0;
  // Removal still in hand in the player's first `EARLY_REMOVAL_ROUNDS` turns
  // (`isRemoval`): on boards that early, whatever is out is rarely what the
  // removal will be wanted for. The deck autopsies' seed 116: Jeskai Striker
  // spent Swords to Plowshares on a Wall of Reverence on its second turn and
  // had nothing for Lathliss later. Later in the game `hand` prices it like
  // any card, as before. By the player's own turns (`turnsBegun`), so every
  // seat's third turn reads alike.
  const round = turnsBegun(state, player);
  const early =
    round <= EARLY_REMOVAL_ROUNDS
      ? 1
      : Math.max(0, (EARLY_REMOVAL_END - round) / (EARLY_REMOVAL_END - EARLY_REMOVAL_ROUNDS));
  let earlyRemoval = 0;
  if (isMe) {
    const answerCosts: { readonly cost: number; readonly reach: number; readonly printed: string | null }[] = [];
    for (const id of zones.hand) {
      const object = state.objects[id];
      if (object === undefined || !registry.has(object.cardName)) continue;
      const def = registry.get(object.cardName);
      if (!def.types.includes("land")) handManaValue += manaValueOf(registry, def.name);
      // By how much of the table it can answer (`answerReach`).
      if (isAnswer(def)) {
        const cost = parseManaCost(def.manaCost);
        answerCosts.push({ cost: manaValue(cost) + (cost.x > 0 ? ANSWER_X : 0), reach: answerReach(state, player, def), printed: def.manaCost });
      }
      if (early > 0 && isRemoval(def)) earlyRemoval += early;
    }
    // And only in its colours: two open lands held up Counterspell whatever
    // they made. A Forest went down on turn one for An Offer You Can't Refuse
    // where a tapped Triome would have cost nothing, and a tapped dual on turn
    // two over the Island that made {U}{U} (games read by eye, 2026-12-22).
    let open = untappedMana;
    const sources = answerCosts.length > 0 && open > 0 ? manaSourceColors(state, registry, player, true) : [];
    let share = 1;
    for (const { cost, reach, printed } of answerCosts.sort((x, y) => x.cost - y.cost)) {
      if (cost > open) break;
      if (pipsShort(printed, sources) > 0) continue;
      open -= cost;
      answers += share * reach;
      share *= NEXT_ANSWER;
    }
    // Scaled by what the opponents still hold: a counterspell is worth
    // keeping for the spells to come, and those are in their hands. At
    // `ANSWER_HAND` cards each it's the reserve it always was; with every
    // hand empty it's nothing, so the bot counters what's in front of it;
    // at full grip, up to twice as much, so a Grizzly Bears goes by. And by
    // what they can cast yet (`answerManaScale`): little on the first turns.
    if (answers > 0) answers *= answerHandScale(state, player) * answerManaScale(state, player);
  }

  let graveyardCastable = 0;
  // The cards nothing of their own makes castable: a permanent of ours may
  // (`reachedFromGraveyard`).
  const plain: ObjectId[] = [];
  for (const id of zones.graveyard) {
    const object = state.objects[id];
    if (object === undefined) continue;
    if (castableFromGraveyard(registry, object)) graveyardCastable += 1;
    else if (graveyardPlays.length > 0) plain.push(id);
  }
  if (plain.length > 0) graveyardCastable += reachedFromGraveyard(state, registry, player, graveyardPlays, plain);
  // And a card of ours waiting under a permanent that returns it.
  let exiled = 0;
  // Cards in exile the player may still cast (`exiledReach`), each at what it
  // would be worth in hand, those with an end in sight the best first, and
  // cards on their way to the hand.
  valueEngines += drawsPunished(state, registry, drawPunishing, opponents);
  // A rock that is a card in waiting, past the lands a turn spends.
  if (landCount >= ROCK_SPENT_AT) {
    for (const { count, manaValue } of spentRocks) {
      otherPermanents -= (1 - ROCK_SPENT) * count;
      permanentManaValue -= (1 - ROCK_SPENT) * manaValue * count;
      nonlandMana -= (1 - ROCK_SPENT) * count;
    }
  }
  let cardsInReach = drawsOnTheWay(state, player) + broughtIn;
  const limited: number[] = [];
  for (const id of state.zones.shared.exile) {
    const object = state.objects[id];
    if (object === undefined) continue;
    if (waitsToReturn(state, registry, player, object)) graveyardCastable += 1;
    else {
      const reach = exiledReach(player, object);
      if (reach !== 0) {
        const quality = isMe ? handCardQuality(state, registry, player, id, landCount, Math.max(0, landCap)) : 1;
        if (reach === "limited") limited.push(quality);
        else cardsInReach += reach * quality;
      }
    }
    if (isMe && object.owner === player) exiled += 1;
  }
  limited.sort((a, b) => b - a).forEach((quality, i) => (cardsInReach += quality * (LIMITED_SHARES[i] ?? 0.1)));

  const cap = Math.max(0, landCap);
  let extraTokens = 0;
  let resourceTokens = 0;
  for (const { count, resource } of tokenPiles.values()) {
    if (resource) resourceTokens += Math.min(count, TOKEN_CAP);
    else otherPermanents += Math.min(count, TOKEN_CAP);
    extraTokens += Math.min(Math.max(0, count - TOKEN_CAP), EXTRA_TOKEN_CAP);
  }

  // A life total that can't change isn't running out (Platinum Emperion).
  // Each rad counter takes one, and goes, as it mills a nonland card (rule
  // 728.1): that much is lost already, only later.
  const irradiated = p.life - RAD_LIFE * (p.counters.rad ?? 0);
  const life = p.life < LIFE_DANGER_AT && playerLifeCantChange(state, registry, player) ? LIFE_DANGER_AT : irradiated;
  // The hand, and what else is counted of its cards, by the turns left for it.
  const held = zones.hand.length;
  const hand = countedHand(held, zones.library.length, landCount);
  const handShare = held === 0 ? 1 : hand / held;
  return {
    life,
    lifeDanger: Math.max(0, LIFE_DANGER_AT - life),
    lifeBrink: Math.max(0, LIFE_BRINK_AT - life),
    // Our own only: our spare life is a resource to spend, but an opponent's
    // is still the clock — discounting theirs too made chip damage at 40
    // worth less, and `bot:diff` showed v2 holding back a dozen attacks.
    lifeSurplus: isMe ? Math.max(0, p.life - LIFE_SURPLUS_ABOVE) : 0,
    trackRecord,
    // How far our own hand is from a hand of average cards (`hand-worth.ts`):
    // a tutor with something to find, a land past the ones we want, a spell
    // still out of reach. Ours only, like `handManaValue`.
    handQuality: isMe
      ? handShare *
        handQualityOf(
          state,
          registry,
          player,
          landCount,
          cap,
          handReadForKeeps ? (def) => worthKeeping(registry, def, opponents) : undefined,
        )
      : 0,
    // The cards on top of our library against an average draw
    // (`libraryTopWorth`). Ours only, and only inside one of our decisions.
    libraryTop: isMe ? libraryTopWorth(state, registry, player, landCount, cap) + looksWorth(state, player) : 0,
    // A standing trigger that wins the game at an upkeep to come, by how near
    // its `if` is, or a second cast that does; nothing for a player who can't
    // win (Platinum Angel's opponents). In full, too, for whatever keeps a
    // player in who would have lost, or soon will: taken, the game is over for
    // them.
    winAhead:
      onlyKeptIn(state, player, false) && playerCantLoseGame(state, registry, player, p.life <= 0 ? "zero-life" : undefined)
        ? 1
        : winAhead > 0 && !playerCantWinGame(state, registry, player)
          ? winAhead
          : 0,
    // Our lands this line has returned to hand, behind the first there, while
    // the board still wants lands: one is played a turn, so the rest are
    // turns away from being lands again.
    landsReturned: isMe && landCount < cap ? landsReturned(state, registry, player) : 0,
    // The nearest loss that isn't life: the worst commander's damage, or
    // poison on the same scale (10 counters lose as 21 damage does). Folded
    // into one term, so the one weight reads poison too.
    // Squared over 21 — 21 still counts 21, but a hit counts more the nearer
    // it brings the loss: a commander's first 3 points cost 0.4 rather than
    // 3, its last 3 cost 5.6. Linear, the first hit of a 3-power commander
    // was worth chump-blocking with a token at 35 life.
    // Under a damage multiplier (`damageTimes`) what is left of the 21 goes
    // that many times faster: 6 taken with 15 to go is, doubled, 7.5 to go.
    // Read for our own seat only: the same speed-up of our commander's
    // clock on an opponent is real, but counted it paid for the doubler by
    // itself (one hit of Kardur's, doubled, outscored the Slicer that then
    // killed us), and we are the one seat we can't afford to misjudge.
    commanderDamage: commanderDamageCurve(
      Math.max(
        0,
        ...Object.entries(p.commanderDamageTaken).map(([commander, taken]) => {
          const source = isMe ? state.objects[commander as ObjectId] : undefined;
          const over = source === undefined ? 1 : times(source.zone === "battlefield" ? source.controller : source.owner, player);
          return over === 1 ? taken : COMMANDER_DAMAGE_LETHAL - (COMMANDER_DAMAGE_LETHAL - taken) / over;
        }),
        ((p.counters.poison ?? 0) * COMMANDER_DAMAGE_LETHAL) / POISON_LETHAL,
      ),
    ),
    hand,
    handManaValue: handManaValue * handShare,
    creatures,
    power,
    toughness,
    evasivePower,
    combatKeywords,
    untappedCreatures,
    lands: Math.min(landCount, cap),
    extraLands: Math.min(EXTRA_LAND_CAP, Math.max(0, landCount - cap)) + SPARE_LAND * Math.max(0, landCount - cap - EXTRA_LAND_CAP),
    untappedMana,
    otherPermanents,
    guards,
    // Only while some opponent has a creature to attack with.
    shields:
      shieldsHeld > 0 &&
      state.zones.shared.battlefield.some((other) => {
        const o = state.objects[other];
        return (
          o !== undefined &&
          o.controller !== player &&
          state.players[o.controller]?.hasLost === false &&
          computeCharacteristics(state, registry, other).types.includes("creature")
        );
      })
        ? shieldsHeld
        : 0,
    permanentManaValue,
    loyalty,
    counters: counters + playerProgress(p),
    // Our own cards in exile count as still there. `library`'s 0.05 a card
    // is the counterweight to `graveyard`'s (a mill at ourselves must not
    // read as a gift); what a short library really costs is `libraryDanger`,
    // which counts the library alone. A card exiled off our own library
    // fills no graveyard, and charged 0.05 each, a dig read as a loss:
    // Demonic Consultation for the best card in a sixty-card library exiles
    // half of it on average, a point and a half against the 0.7 the find was
    // worth, and the search never cast it (2026-11-23). An opponent's is
    // counted as it is: exiling their library is still a mill.
    library: zones.library.length + exiled,
    // Nothing to an opponent who can't lose, until what says so is gone. Ours
    // stands: Platinum Angel is no reason to draw our last cards.
    libraryDanger:
      !isMe && zones.library.length < LIBRARY_DANGER_AT && playerCantLoseGame(state, registry, player)
        ? 0
        : Math.max(0, LIBRARY_DANGER_AT - zones.library.length),
    graveyard: zones.graveyard.length,
    graveyardCastable,
    energy: p.energy,
    monarch: state.monarch === player ? 1 : 0,
    initiative: state.initiative === player ? 1 : 0,
    // Only the emblems a player made for themselves: one an opponent gave
    // them (Ob Nixilis Reignited's) punishes them, it's no asset.
    emblems: state.emblems.filter((e) => e.owner === player && (e.createdBy ?? e.owner) === player && e.expires === undefined).length,
    commanderTax: Object.values(p.commanderCastCounts).reduce((a, b) => a + b, 0),
    nonlandMana: nonlandMana - stuckMana,
    drawEngines,
    commanderOnBoard,
    // How near our commander waiting in the command zone is to being cast
    // next turn (`land-colors.ts`'s `commanderReadiness`): ours only, as the
    // hand it reads is hidden.
    commanderReady: isMe ? commanderReadiness(state, registry, player) : 0,
    // An opponent's permanents everyone knows are in their hand, a bounced one
    // first of all: cast again, they are back.
    comingBack: isMe
      ? 0
      : comingBack(state, registry, player, landCount + nonlandMana - stuckMana, (name) => manaValueOf(registry, name), manaPerTurn),
    idlePower,
    extraTokens,
    threat,
    answers,
    resourceTokens,
    tokenEngines,
    valueEngines,
    standingEffects,
    earlyRemoval,
    // Mana from rocks and creatures in the opening rounds, on top of
    // `nonlandMana`: a turn-one Sol Ring is worth killing then and much less
    // by turn six (the user's ask, 2026-10-04). A land past one per land drop
    // the player has had is the same acceleration — a turn-two Rampant Growth
    // is the turn-two Arcane Signet — and counted as only rocks and
    // creatures, the bot looted with Roiling Dragonstorm over Rampant Growth
    // on turn two (a live game, 2026-10-12). A natural land drop never
    // counts, so a land-pass turn gains nothing.
    // An opponent's stuck mana (`stuckMana`) is off it as well: a tapped
    // Mana Vault speeds them up no more, and in full it outweighed their
    // other rocks threefold (kept game MDNZC). Ours stays counted, so that
    // tapping our own rock for a spell reads as no loss.
    // A land short of one per drop counts the other way, for us alone: one
    // that only caught us up earned nothing here, so with two lands and none
    // in hand, killing an Ornithopter of Paradise outweighed the land Summon:
    // Fenrir finds (56NMD-1 turn 9, 2026-12-22). Theirs stays at nothing, or a
    // land of theirs destroyed would count twice.
    earlyMana:
      (nonlandMana - (isMe ? 0 : stuckMana) + Math.max(isMe ? -Infinity : 0, landCount - landDropsHad(state, player))) *
      earlyManaShare(state),
    smallTokens,
    cardsInReach,
    // The bill a Pact leaves for the next upkeep.
    owedMana: state.delayedTriggers.length === 0 ? 0 : owedNextUpkeep(state, player),
    // Another turn is a card, the mana again and an attack, worth what the
    // board makes of them. At nothing, v2 never cast an extra-turn spell: not
    // Time Warp, Expropriate or Nexus of Fate (the census of 2026-12-16).
    extraTurns:
      turnsAhead(state, player) *
      (TURN_DRAW +
        TURN_MANA * Math.min(TURN_MANA_CAP, landCount + nonlandMana) +
        TURN_POWER * Math.max(0, power - idlePower) +
        TURN_LOYALTY * planeswalkers),
  };
}
