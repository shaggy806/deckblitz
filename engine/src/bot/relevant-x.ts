/**
 * The X values worth a rollout, read off the board.
 *
 * A bot offered "{B}, Sacrifice X Squirrels: target creature gets +X/-X" used
 * to try the largest X and no other: X paid in mana is mana that empties at
 * the end of the turn, but a Squirrel is not. Chatterfang, Squirrel General's
 * bot gave up all four tokens and Chatterfang himself to kill a 2/3 that three
 * of the tokens would have killed (the top commanders' average decks,
 * 2026-12-16). Trying every X would be exact and far too slow: forty rollouts
 * for that one ability, 0.8 s of a decision's second.
 *
 * Neither is needed. From one X to the next the same thing happens once more
 * for the same price, a straight line, and a straight line is best at one of
 * its ends. The line bends only where something happens that one X less
 * doesn't do, or where the price of one more changes:
 *
 * - **the effect's own steps** (`Reading.marks`): the target dies, a player's
 *   life runs out, one more creature dies to a "-X/-X" on all of them, "X is
 *   5 or more". Each is a question whose answer goes from no to yes once as X
 *   grows, so the least X that does it is found by halving the range
 *   (`leastX`), not by trying each;
 * - **where the cheap payment runs out** (`paymentSteps`): the tokens, before
 *   a creature that is a card; the counters a creature lives without; the last
 *   point of loyalty;
 * - **the smallest and the largest X**, where each X brings something of its
 *   own: a card, a token, a point at a player (`Reading.grows`).
 *
 * Everything between is worth less than one of its neighbours and is never
 * played out. An X that can't reach any step of an effect that does nothing
 * else (a -X/-X too small for its target) is no move at all.
 *
 * What an effect does with X is read from its definition alone, by the kinds
 * of effect listed here. One that uses X in any other way has no reading, and
 * its offer stands as it was.
 */

import type { LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { offerTexts } from "../cast-text.js";
import { computeCharacteristics } from "../characteristics.js";
import { filterReadsX, manaValueOfObject, matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { rulesTextName } from "../state.js";
import type { TargetRef } from "../target.js";
import { targetValue } from "../target-polarity.js";
import type { XsFor } from "./candidates.js";
import { damageToKill } from "./damage-proof.js";
import { printedAbilityOf } from "./printed-ability.js";

type XOffer = Extract<LegalAction, { kind: "cast-spell" | "activate-ability" }>;

/** The most of a mass effect's steps played out: each toughness on a wide
 * board is a step, and these are the ones that take the most from the other
 * side for what they take from ours. */
const MASS_STEPS = 3;

/** What a point of X is worth to a mass effect that hits the players too,
 * beside what it kills (`targetValue`'s scale: a 2/2 for two is 6). */
const EACH_X = 0.5;

interface Asked {
  readonly state: GameState;
  readonly registry: CardRegistry;
  readonly me: PlayerId;
  /** The permanent whose ability it is, or the card being cast. */
  readonly source: ObjectId;
  readonly targets: readonly (TargetRef | null)[];
  readonly low: number;
  readonly high: number;
}

/** What an effect does with X. */
interface Reading {
  /** The X's at which something happens that one less doesn't do. */
  readonly marks: Set<number>;
  /** The X's a mass effect takes one of ours at. */
  readonly costs: Set<number>;
  /** The same for a mass effect, each with what dying there is worth: the
   * other side's creatures less our own. */
  readonly mass: Map<number, number>;
  /** Whether each X brings something of its own (a card, a token, a point of
   * damage at a player). */
  grows: boolean;
  /** The X's that empty an opponent's library and draw once more. */
  readonly decks: Set<number>;
  /** The most X that leaves us a library to draw from, and alive. */
  ceiling: number;
  /** Whether something in the effect has nothing to do with X. */
  fixed: boolean;
  /** Whether X is used in a way this can't read. */
  unread: boolean;
}

/** `amount` at this X, where X and numbers are all it is made of. */
function amountAt(amount: unknown, x: number): number | undefined {
  if (typeof amount === "number") return amount;
  if (amount === "x") return x;
  if (amount === null || typeof amount !== "object") return undefined;
  const made = amount as { readonly product?: unknown; readonly sum?: unknown; readonly powerOfTwo?: unknown };
  if (made.powerOfTwo !== undefined) {
    const n = amountAt(made.powerOfTwo, x);
    return n === undefined ? undefined : 2 ** n;
  }
  const parts = Array.isArray(made.product) ? made.product : Array.isArray(made.sum) ? made.sum : undefined;
  if (parts === undefined) return undefined;
  let total = made.product !== undefined ? 1 : 0;
  for (const part of parts) {
    const n = amountAt(part, x);
    if (n === undefined) return undefined;
    total = made.product !== undefined ? total * n : total + n;
  }
  return total;
}

/** Whether X appears anywhere in `value`. */
function mentionsX(value: unknown): boolean {
  if (value === "x") return true;
  if (value === null || typeof value !== "object") return false;
  return Array.isArray(value) ? value.some(mentionsX) : Object.values(value).some(mentionsX);
}

/** The least X from `low` to `high` that `holds`, which once true stays true
 * as X grows: found by halving, so a range of thirty takes five questions. */
export function leastX(low: number, high: number, holds: (x: number) => boolean): number | undefined {
  if (low > high || !holds(high)) return undefined;
  let no = low - 1;
  let yes = high;
  while (yes - no > 1) {
    const middle = (no + yes) >> 1;
    if (holds(middle)) yes = middle;
    else no = middle;
  }
  return yes;
}

/** The least X whose damage kills the permanent, or finishes a planeswalker. */
function damageKills(ask: Asked, id: ObjectId, amount: unknown): number | undefined {
  const object = ask.state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return undefined;
  const c = computeCharacteristics(ask.state, ask.registry, id);
  let need: number | undefined;
  if (c.types.includes("planeswalker")) need = object.counters.loyalty ?? 0;
  else if (c.types.includes("battle")) need = object.counters.defense ?? 0;
  // A spell's or an ability's, not combat's: a Fog Bank dies to it.
  const toKill = c.types.includes("creature") ? damageToKill(ask.state, ask.registry, id, { combat: false }) : Infinity;
  if (toKill !== Infinity) {
    const source = ask.state.objects[ask.source];
    const deathtouch =
      source?.zone === "battlefield" && computeCharacteristics(ask.state, ask.registry, ask.source).keywords.has("deathtouch");
    const lethal = deathtouch ? 1 : toKill;
    need = need === undefined ? lethal : Math.min(need, lethal);
  }
  return need === undefined ? undefined : leastX(ask.low, ask.high, (x) => (amountAt(amount, x) ?? 0) >= need);
}

/** The least X whose change to its toughness kills the creature: to 0 or
 * less, which nothing saves it from, or to what it has taken, with `more` to
 * come. */
function toughnessKills(ask: Asked, id: ObjectId, change: unknown, more = 0): number | undefined {
  const object = ask.state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return undefined;
  const c = computeCharacteristics(ask.state, ask.registry, id);
  if (!c.types.includes("creature")) return undefined;
  const marked = c.keywords.has("indestructible") ? 0 : object.damageMarked + more;
  const need = c.lethalDamageByPower === true ? c.toughness : c.toughness - marked;
  return leastX(ask.low, ask.high, (x) => need + (amountAt(change, x) ?? 0) <= 0);
}

/** The damage a creature is about to take in this combat from those it fights,
 * once blocks are declared: 0 outside one. */
function fightDamage(ask: Asked, id: ObjectId): number {
  const object = ask.state.objects[id];
  if (object === undefined || ask.state.turn.step !== "declare-blockers") return 0;
  const fought = object.attacking !== null ? object.blockedBy : object.blocking !== null ? [object.blocking] : [];
  let damage = 0;
  for (const other of fought) {
    if (ask.state.objects[other]?.zone === "battlefield") damage += Math.max(0, computeCharacteristics(ask.state, ask.registry, other).power);
  }
  return damage;
}

/** Damage and life lost: each point of it counts at an opponent, and the last
 * of one's life most of all; at us, as much as we live through. */
function atPlayers(ask: Asked, reading: Reading, players: readonly PlayerId[], amount: unknown): void {
  for (const player of players) {
    const life = ask.state.players[player]?.life ?? 0;
    if (ask.state.players[player]?.hasLost === true) continue;
    const kills = leastX(ask.low, ask.high, (x) => (amountAt(amount, x) ?? 0) >= life);
    if (player === ask.me) {
      if (kills !== undefined) reading.ceiling = Math.min(reading.ceiling, kills - 1);
      continue;
    }
    reading.grows = true;
    if (kills !== undefined) reading.marks.add(kills);
  }
}

/** Cards drawn: each counts, until one more than the library holds, which
 * loses the game (rule 704.5b). Mathemagics' 2ˣ is sixty-four at X = 6. */
function drawnBy(ask: Asked, reading: Reading, players: readonly PlayerId[], amount: unknown): void {
  reading.grows = true;
  for (const player of players) {
    if (ask.state.players[player]?.hasLost === true) continue;
    const library = ask.state.zones.perPlayer[player]?.library.length ?? 0;
    const decked = leastX(ask.low, ask.high, (x) => (amountAt(amount, x) ?? 0) > library);
    if (decked === undefined) continue;
    if (player === ask.me) reading.ceiling = Math.min(reading.ceiling, decked - 1);
    else reading.decks.add(decked);
  }
}

/** The players a `who` names, as far as it can be told: `undefined` where it
 * is neither us, our opponents nor everyone. */
function playersOf(ask: Asked, who: unknown): readonly PlayerId[] | undefined {
  const all = ask.state.turnOrder;
  if (who === undefined || who === "you") return [ask.me];
  if (who === "each-player") return all;
  if (who === "each-opponent" || who === "opponents") return all.filter((p) => p !== ask.me);
  return undefined;
}

/** Where a mass effect takes one more creature: `dies` is the least X it dies
 * at. What it is worth is summed up to each step, theirs less ours. */
function massSteps(
  ask: Asked,
  reading: Reading,
  filter: CardFilter,
  /** The target slot whose player's permanents alone it reaches. */
  slot: unknown,
  dies: (id: ObjectId) => number | undefined,
): void {
  const aimed = typeof slot === "number" ? ask.targets[slot] : undefined;
  const only = aimed === undefined || aimed === null ? undefined : aimed.kind === "player" ? aimed.player : ask.state.objects[aimed.object]?.controller;
  const at = new Map<number, number>();
  for (const id of ask.state.zones.shared.battlefield) {
    const object = ask.state.objects[id];
    if (object === undefined || id === ask.source || (only !== undefined && object.controller !== only)) continue;
    if (!matchesFilter(ask.state, ask.registry, id, filter, { you: ask.me })) continue;
    const x = dies(id);
    if (x === undefined) continue;
    const worth = targetValue(ask.state, ask.registry, { kind: "object", object: id }) * (object.stackCount ?? 1);
    at.set(x, (at.get(x) ?? 0) + (object.controller === ask.me ? -worth : worth));
    if (object.controller === ask.me) reading.costs.add(x);
  }
  let total = 0;
  for (const x of [...at.keys()].sort((a, b) => a - b)) {
    total += at.get(x) ?? 0;
    reading.mass.set(x, (reading.mass.get(x) ?? 0) + total);
  }
}

/** The clause of `filter` that says "mana value X or less", and nothing else
 * of it reading X: the number X is held to. */
function manaValueUpToX(filter: CardFilter): CardFilter | undefined {
  const clause = filter.manaValue;
  if (clause === undefined || clause.op !== "lte" || !mentionsX(clause.n)) return undefined;
  const { manaValue: _clause, ...rest } = filter;
  return filterReadsX(rest as CardFilter) ? undefined : (rest as CardFilter);
}

/** Effects whose X is simply how much of them there is. */
const GROWING: ReadonlySet<string> = new Set([
  "gain-life",
  "create-token",
  "create-token-copy",
  "scry",
  "surveil",
  "mill",
  "amass",
  "impulse-exile",
  "exile-from-library",
  "monstrosity",
  "become",
  "prevent-damage",
  "add-mana",
  "repeat",
]);

/** Effects that only hold others together: read through them. */
const HOLDING: ReadonlySet<string> = new Set(["sequence", "for-each-target", "exile-if-dies-this-turn"]);

function read(ask: Asked, effect: unknown, reading: Reading): void {
  if (effect === null || effect === undefined) return;
  if (Array.isArray(effect)) {
    for (const each of effect) read(ask, each, reading);
    return;
  }
  const node = effect as {
    readonly kind?: string;
    readonly target?: unknown;
    readonly who?: unknown;
    readonly amount?: unknown;
    readonly power?: unknown;
    readonly toughness?: unknown;
    readonly counter?: unknown;
    readonly filter?: CardFilter;
    readonly whose?: unknown;
    readonly controlledByTarget?: unknown;
    readonly condition?: { readonly kind?: unknown; readonly compare?: { readonly op?: unknown; readonly n?: unknown } };
    readonly effects?: unknown;
    readonly effect?: unknown;
    readonly then?: unknown;
    readonly else?: unknown;
  };
  if (!mentionsX(node)) {
    reading.fixed = true;
    return;
  }
  const target = typeof node.target === "number" ? ask.targets[node.target] : undefined;
  const kind = node.kind ?? "";
  if (HOLDING.has(kind)) {
    read(ask, node.effects, reading);
    read(ask, node.effect, reading);
    return;
  }
  switch (kind) {
    case "damage": {
      if (target === undefined || target === null) {
        const players = typeof node.target === "number" ? [] : playersOf(ask, node.who);
        if (players === undefined) reading.unread = true;
        else atPlayers(ask, reading, players, node.amount);
        return;
      }
      if (target.kind === "player") {
        atPlayers(ask, reading, [target.player], node.amount);
        return;
      }
      // Our own creature damaged on purpose (a Brash Taunter) is for what it
      // does with the damage, which isn't read here.
      if (ask.state.objects[target.object]?.controller === ask.me) {
        reading.unread = true;
        return;
      }
      const kills = damageKills(ask, target.object, node.amount);
      if (kills !== undefined) reading.marks.add(kills);
      return;
    }
    case "lose-life":
    case "draw": {
      const players = target?.kind === "player" ? [target.player] : node.target === undefined ? playersOf(ask, node.who) : undefined;
      if (players === undefined) reading.unread = true;
      else if (kind === "draw") drawnBy(ask, reading, players, node.amount);
      else atPlayers(ask, reading, players, node.amount);
      return;
    }
    case "modify-pt": {
      const drops = (amountAt(node.toughness, 1) ?? 0) < (amountAt(node.toughness, 0) ?? 0);
      if (!drops) {
        reading.grows = true;
        return;
      }
      if (target === undefined || target === null || target.kind !== "object") return;
      const kills = toughnessKills(ask, target.object, node.toughness);
      const object = ask.state.objects[target.object];
      if (object?.controller !== ask.me) {
        if (kills !== undefined) reading.marks.add(kills);
        // In a fight, only what the fight leaves of it.
        const beside = toughnessKills(ask, target.object, node.toughness, fightDamage(ask, target.object));
        if (beside !== undefined) reading.marks.add(beside);
        return;
      }
      // Ours, in a combat: the most power it can be given and live.
      if ((object.attacking === null && object.blocking === null) || !mentionsX(node.power)) return;
      const most = kills === undefined ? ask.high : kills - 1;
      if (most >= Math.max(1, ask.low)) reading.marks.add(most);
      return;
    }
    case "add-counter": {
      if (node.counter === "-1/-1" && target?.kind === "object") {
        const kills = toughnessKills(ask, target.object, { product: [node.amount, -1] });
        if (kills !== undefined && ask.state.objects[target.object]?.controller !== ask.me) reading.marks.add(kills);
        return;
      }
      reading.grows = true;
      return;
    }
    case "damage-all":
      if (node.filter === undefined || filterReadsX(node.filter) || node.whose !== undefined) reading.unread = true;
      else massSteps(ask, reading, node.filter, node.controlledByTarget, (id) => damageKills(ask, id, node.amount));
      return;
    case "modify-pt-all": {
      const drops = (amountAt(node.toughness, 1) ?? 0) < (amountAt(node.toughness, 0) ?? 0);
      if (node.filter === undefined || filterReadsX(node.filter) || !drops) reading.unread = true;
      else massSteps(ask, reading, node.filter, node.controlledByTarget, (id) => toughnessKills(ask, id, node.toughness));
      return;
    }
    case "destroy-all":
    case "exile-all": {
      const rest = node.filter === undefined || node.whose !== undefined ? undefined : manaValueUpToX(node.filter);
      if (rest === undefined) {
        reading.unread = true;
        return;
      }
      massSteps(ask, reading, rest, node.controlledByTarget, (id) => {
        if (kind === "destroy-all" && computeCharacteristics(ask.state, ask.registry, id).keywords.has("indestructible")) return undefined;
        const object = ask.state.objects[id];
        const value = object === undefined ? Infinity : manaValueOfObject(ask.registry, object);
        return leastX(ask.low, ask.high, (x) => x >= value);
      });
      return;
    }
    case "conditional": {
      const compare = node.condition?.kind === "x" ? node.condition.compare : undefined;
      if (compare !== undefined && compare.op === "gte" && typeof compare.n === "number") {
        if (compare.n >= ask.low && compare.n <= ask.high) reading.marks.add(compare.n);
      } else if (mentionsX(node.condition)) {
        reading.unread = true;
        return;
      }
      read(ask, node.then, reading);
      read(ask, node.else, reading);
      return;
    }
    default:
      if (GROWING.has(kind)) reading.grows = true;
      else reading.unread = true;
  }
}

/**
 * What a spell's "as an additional cost, sacrifice any number of creatures"
 * may take, where X is how many (Vicious Betrayal), and whether each makes a
 * copy of the spell (Plumb the Forbidden, which is a spell with none given up
 * too). `undefined` for any other, and for one that is only cheaper for them
 * (Dargo, the Shipwrecker).
 */
export function givesUpX(registry: CardRegistry, legal: XOffer): { readonly filter: CardFilter; readonly copies: boolean } | undefined {
  if (legal.kind !== "cast-spell" || !registry.has(legal.cardName)) return undefined;
  const cost = registry.get(legal.cardName).additionalCost;
  if (cost?.sacrificeCount !== "x" || cost.sacrifice === undefined || cost.sacrificeReduces !== undefined) return undefined;
  return { filter: cost.sacrifice, copies: cost.copyForEachSacrificed === true };
}

/** What a spell takes to be cheaper, as many as X says (Dargo, the
 * Shipwrecker; Rottenmouth Viper), which {@link givesUpX} leaves out. */
export function givesUpToPay(registry: CardRegistry, legal: XOffer): CardFilter | undefined {
  if (legal.kind !== "cast-spell" || !registry.has(legal.cardName)) return undefined;
  const cost = registry.get(legal.cardName).additionalCost;
  return cost?.sacrificeCount === "x" && cost.sacrificeReduces !== undefined ? cost.sacrifice : undefined;
}

/** What one more X costs, where that isn't mana: the X's at which it starts to
 * cost more, or `undefined` for a price this doesn't weigh (mana; a tap, cards
 * from a graveyard). `last` is the most X that keeps whatever mustn't be
 * spent: the source itself, a commander. `gives` is whether paying is itself
 * a gain to a board that wants deaths: a sacrifice. `cheap` is whether the
 * first of it is (a token, a counter), and not a loyalty or a card. */
function paymentSteps(
  ask: Asked,
  legal: XOffer,
): { readonly steps: readonly number[]; readonly last: number; readonly gives: boolean; readonly cheap: boolean } | undefined {
  if (legal.kind !== "activate-ability") {
    const given = givesUpX(ask.registry, legal);
    return given === undefined ? undefined : sacrificeSteps(ask, given.filter);
  }
  // "-X": the last point of loyalty is the planeswalker.
  if (legal.loyalty === "-x") {
    const loyalty = ask.state.objects[legal.source]?.counters.loyalty ?? 0;
    const keeps = Math.min(ask.high, loyalty - 1);
    return { steps: keeps >= 1 ? [keeps] : [], last: keeps, gives: false, cheap: false };
  }
  const cost = printedAbilityOf(ask.registry, legal)?.cost;
  if (cost === undefined) return undefined;
  const counters = cost.removeCounter as { readonly kind?: string; readonly count?: unknown; readonly from?: unknown } | undefined;
  if (counters?.count === "x") {
    // Its own +1/+1 counters: as many as leave it alive.
    const c = computeCharacteristics(ask.state, ask.registry, legal.source);
    if (counters.kind !== "+1/+1" || counters.from !== undefined || !c.types.includes("creature")) return { steps: [], last: ask.high, gives: false, cheap: true };
    const keeps = Math.min(ask.high, c.toughness - (ask.state.objects[legal.source]?.damageMarked ?? 0) - 1);
    return { steps: keeps >= 1 ? [keeps] : [], last: keeps, gives: false, cheap: true };
  }
  const sacrifice = cost.sacrifice as { readonly filter?: CardFilter; readonly count?: unknown } | string | undefined;
  if (typeof sacrifice === "object" && sacrifice.count === "x" && sacrifice.filter !== undefined) return sacrificeSteps(ask, sacrifice.filter);
  return undefined;
}

/** {@link paymentSteps} of a sacrifice of X of what `filter` takes, but for
 * the source itself: the tokens, then the cards, then a commander. */
function sacrificeSteps(ask: Asked, filter: CardFilter): NonNullable<ReturnType<typeof paymentSteps>> {
  let tokens = 0;
  let cards = 0;
  for (const id of ask.state.zones.shared.battlefield) {
    const object = ask.state.objects[id];
    if (object === undefined || object.controller !== ask.me || id === ask.source) continue;
    if (!matchesFilter(ask.state, ask.registry, id, filter, { you: ask.me })) continue;
    if (object.isToken === true) tokens += object.stackCount ?? 1;
    else if (object.isCommander !== true) cards += 1;
  }
  const last = Math.min(ask.high, tokens + cards);
  return { steps: tokens >= 1 ? [Math.min(ask.high, tokens)] : [], last, gives: true, cheap: tokens >= 1 };
}

/** The effect an offer's X goes into: the modes it names of a modal ability. */
function effectOf(ask: Asked, legal: XOffer): unknown {
  if (legal.kind === "cast-spell") return legal.castModal === undefined ? offerTexts(ask.registry, legal)[0]?.effect : undefined;
  const effect = printedAbilityOf(ask.registry, legal)?.effect as
    | { readonly kind?: string; readonly modes?: readonly { readonly effect?: unknown }[] }
    | null
    | undefined;
  if (effect?.kind !== "modal" || effect.modes === undefined) return effect ?? undefined;
  return legal.modes === undefined ? undefined : legal.modes.map((m) => effect.modes?.[m]?.effect);
}

/** Whether a permanent of ours is paid for others dying or being sacrificed
 * (Blood Artist): then each X of a sacrifice brings something of its own. */
function paidForDeaths(ask: Asked): boolean {
  return ask.state.zones.shared.battlefield.some((id) => {
    const object = ask.state.objects[id];
    if (object === undefined || object.controller !== ask.me) return false;
    const name = rulesTextName(object);
    if (!ask.registry.has(name)) return false;
    return (ask.registry.get(name).triggered ?? []).some(({ trigger }) => {
      if (trigger.on !== "dies" && trigger.on !== "sacrifice" && trigger.on !== "leaves-battlefield") return false;
      return trigger.who !== "self" && !(trigger.on === "sacrifice" && trigger.selfOnly === true);
    });
  });
}

/**
 * {@link relevantXs} on this board, for `candidateActions` to ask of each
 * choice of targets in turn, best first. What each sacrifice brings by itself
 * (`paidForDeaths`) doesn't turn on the target, so it is weighed at the first
 * target alone: one more rollout, not one more for each.
 */
export function relevantXsOn(state: GameState, registry: CardRegistry, me: PlayerId): XsFor {
  let weighed = false;
  return (legal, targets) => {
    const xs = relevantXs(state, registry, me, legal, targets, weighed);
    if (xs !== undefined && xs.length > 0) weighed = true;
    return xs;
  };
}

/** The least X an offer allows: 0 where it names none. */
function low(legal: XOffer): number {
  return Math.max(legal.xCost?.minX ?? 0, 0);
}

/** Whether `legal` is an untapped land's own "{X}…: this becomes an X/X
 * creature", which its own mana could help to pay for. */
function animatesItsLand(ask: Asked, legal: XOffer): boolean {
  if (legal.kind !== "activate-ability") return false;
  const object = ask.state.objects[legal.source];
  if (object === undefined || object.tapped || object.zone !== "battlefield" || !ask.registry.has(object.cardName)) return false;
  const def = ask.registry.get(object.cardName);
  const effect = def.activated[legal.abilityIndex]?.effect;
  return def.types.includes("land") && effect?.kind === "become" && effect.target === "source";
}

/** An offer's X read off this board: `undefined` where X is fixed by the offer,
 * or is in a cost worked out for its largest (delve, convoke) or only making
 * it cheaper. */
function readingOf(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  legal: XOffer,
  targets: readonly (TargetRef | null)[],
): { readonly ask: Asked; readonly reading: Reading } | undefined {
  const xCost = legal.xCost;
  if (xCost === undefined || legal.divide !== undefined) return undefined;
  const low = Math.max(xCost.minX ?? 0, 0);
  if (low >= xCost.maxX) return undefined;
  if (
    legal.kind === "cast-spell" &&
    (legal.delve !== undefined || legal.convoke !== undefined || legal.xCost?.sacrifice === true || legal.xCost?.removesCounters === true)
  ) {
    return undefined;
  }
  const source = legal.kind === "cast-spell" ? legal.card : legal.source;
  const ask: Asked = { state, registry, me, source, targets, low: Math.max(1, low), high: xCost.maxX };
  const reading: Reading = {
    marks: new Set(),
    costs: new Set(),
    mass: new Map(),
    decks: new Set(),
    ceiling: Infinity,
    grows: false,
    fixed: false,
    unread: false,
  };
  read(ask, effectOf(ask, legal), reading);
  // Each creature given up copies the spell, and it is a spell without them.
  if (givesUpX(registry, legal)?.copies === true) {
    reading.grows = true;
    reading.fixed = true;
  }
  return { ask, reading };
}

/** What a mass effect has taken by this X: what its last step took. */
function takenBy(reading: Reading, x: number): number {
  let worth = 0;
  let last = 0;
  for (const [step, total] of reading.mass) {
    if (step > x || step < last) continue;
    last = step;
    worth = total;
  }
  return worth;
}

/**
 * The X's to play a mass effect out at, best first: its steps, and where each
 * X brings something besides (a point at every player), the X just short of
 * one that takes a creature of ours. Ranked by what dies, with `EACH_X` a
 * point of X, and the best `most` that take something kept.
 */
function massXs(ask: Asked, reading: Reading, most: number): number[] {
  const each = reading.grows ? EACH_X : 0;
  const xs = new Set([...reading.mass.keys(), ...(reading.grows ? [...reading.costs].map((x) => x - 1) : [])]);
  return [...xs]
    .filter((x) => x >= ask.low)
    .map((x) => ({ x, worth: takenBy(reading, x) + each * x }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth || a.x - b.x)
    .slice(0, most)
    .map(({ x }) => x);
}

/** What a mass effect takes at this X, theirs less ours (`targetValue`), where
 * the offer is one this reads: 0 where nothing dies. */
export function massWorthAt(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  legal: XOffer,
  targets: readonly (TargetRef | null)[],
  x: number,
): number {
  const asked = readingOf(state, registry, me, legal, targets);
  return asked === undefined ? 0 : takenBy(asked.reading, x);
}

/**
 * The X's worth playing out for `legal` at `targets`, the likeliest first, or
 * `undefined` where this has nothing to say and the offer's own X stands: X
 * fixed by the offer, X paid in mana for one target, an effect that uses X in
 * a way not read here. An empty list is an offer that does nothing at any X.
 */
export function relevantXs(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  legal: XOffer,
  targets: readonly (TargetRef | null)[],
  /** A target after the first: a mass effect's best step alone, and nothing
   * for what a sacrifice brings whatever it is aimed at. */
  later = false,
): readonly number[] | undefined {
  const asked = readingOf(state, registry, me, legal, targets);
  if (asked === undefined) return undefined;
  const { ask, reading } = asked;
  const { high } = ask;
  // A land that makes itself a creature (Lair of the Hydra): the largest X taps
  // the land too, and it can't attack. The one it needn't pay for comes first.
  if (ask.low < high && animatesItsLand(ask, legal)) return [high - 1, high];
  if (reading.unread || (reading.marks.size === 0 && reading.mass.size === 0 && !reading.grows && reading.fixed)) return undefined;

  // No X that takes our last card or our last life: the most that doesn't.
  const most = Math.min(high, reading.ceiling);
  const masses = massXs(ask, reading, later ? 1 : MASS_STEPS);
  const payment = paymentSteps(ask, legal);
  if (payment === undefined) {
    // Paid in mana, or in life. One target is left at the offer's own X, as
    // what mana is left over is mostly worth nothing, but for cards drawn:
    // just enough to empty an opponent's library, and all of ours but what
    // would lose us the game. All of ours and more is still tried: with a
    // Laboratory Maniac out it wins.
    if (reading.mass.size === 0) {
      if (reading.decks.size === 0 && most >= high) return undefined;
      const xs = [...reading.decks].filter((x) => x <= most).sort((a, b) => a - b);
      return [...new Set([...xs, ...(most < high ? [most, high] : [])])].filter((x) => x >= low(legal));
    }
    // A mass effect's steps are news: more X kills our own too.
    const inLife = legal.kind === "cast-spell" && legal.xCost?.paidInLife === true;
    if (masses.length === 0 && !reading.grows) return inLife ? [] : undefined;
    const xs = [...masses, ...reading.marks, ...(reading.grows && !inLife ? [most] : [])];
    return [...new Set(xs)].filter((x) => x >= ask.low && x <= most);
  }

  const xs = new Set<number>([...[...reading.marks].sort((a, b) => a - b), ...masses]);
  // Each X brings something: up to where one more costs more, up to what must
  // be kept, and all of it, which is right where that is lost anyway (a
  // commander a suspended removal spell is about to take).
  const grows = reading.grows || (!later && payment.gives && xs.size > 0 && paidForDeaths(ask));
  if (grows) {
    // The least, where that already does the rest of what the card says (a
    // creature tapped), or where nothing paid is cheap: loyalty, a card.
    if (reading.grows && (reading.fixed || !payment.cheap)) xs.add(ask.low);
    for (const x of payment.steps) xs.add(x);
    xs.add(payment.last);
    xs.add(high);
  }
  if (most < high) xs.add(most);
  const all = [...xs].filter((x) => x >= ask.low && x <= most);
  // With nothing given up it is still the spell.
  return givesUpX(registry, legal)?.copies === true && low(legal) === 0 ? [0, ...all] : all;
}
