/**
 * Digging for a card: a tutor that pays in library instead of mana.
 *
 * Two shapes, read off a card's effect:
 *
 * - **Named** (Demonic Consultation, Divining Witch, Spoils of the Vault):
 *   choose a card name, then reveal from the top until that card and put it
 *   into the hand. The name is the tutor's pick, so it is chosen as one
 *   (`hand-worth.ts`'s quality, the card the hand most wants: a land when
 *   short, else the best spell within reach), among the names the dig is
 *   safe for.
 * - **Until taken** (Tainted Pact): exile from the top one at a time, and
 *   stop at the card we take. The bot takes the first card near the best the
 *   library still holds.
 *
 * Both used to be answered with no aim. Consultation named the card the
 * library held most copies of (a Swamp), which the search scored a wash and
 * never cast; Tainted Pact took whatever came first (a player's report,
 * 2026-11-23, `docs/bot-misplays.md`).
 *
 * **What a dig risks**, read from how many copies the library holds and
 * never from where they lie (a player knows their list, not its order):
 *
 * - The cards exiled first can hold every copy (Consultation's top six): the
 *   whole library is exiled, and the next draw loses the game. One copy in a
 *   library of N is there 6 times in N.
 * - Each card exiled can cost a life (Spoils of the Vault), and the card can
 *   lie deeper than our life total.
 * - What is left has to last the game: {@link LEFT_MIN} cards.
 *
 * A name is **safe** while the chance of any of them is at most
 * {@link RISK_MAX} (Tainted Pact, which sees each card, takes any once the
 * library is down to {@link TAKE_ANY_AT}). One copy lies anywhere, so in a
 * library of eighty-eight it is in the top six or the last twenty 30 times
 * in 100: Consultation digs for a card with copies to spare, a land mostly,
 * or for the one that wins the game (`dig-win.ts`), or for the piece a combo
 * waits on. Until 2026-12-30 the twenty were what it *expected* to keep, and
 * any single card of a library of sixty was safe: one game in four that
 * began so ended on an empty library, and being dealt Consultation cost its
 * player 6 points of win chance against a blank card
 * (`docs/plans/card-strength.md`).
 *
 * Pure over the state and the card definitions, like `hand-worth.ts`.
 */

import type { CardDefinition } from "../cards/define.js";
import { CHOSEN_CARD_NAME } from "../effects.js";
import type { EffectSpec } from "../effects.js";
import type { CardRegistry } from "../cards.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { manaValue, parseManaCost } from "../mana.js";
import { thisWayEntries } from "../this-way.js";

/** The most a dig may risk of losing the game outright. A commander deck's
 * one copy sits in Consultation's top six 6 times in N: 7% at eighty-eight
 * cards, 10% at sixty. */
export const RISK_MAX = 0.1;
/** The cards a named dig has to leave in the library, but for one time in
 * {@link RISK_MAX}: past where a library starts to be a clock
 * (`features.ts`'s `LIBRARY_DANGER_AT`, 15). */
export const LEFT_MIN = 20;
/** Where Tainted Pact stops turning cards down: twice that clock. */
export const TAKE_ANY_AT = 30;
/** Tainted Pact takes the first card worth this share of the best card the
 * library holds: a land the board wants (1.25) beside a library whose best
 * is at the cap (1.5), not an average card. */
const TAKE_SHARE = 0.8;
/** Of our life, the most a dig is expected to cost (Spoils of the Vault). */
const LIFE_SHARE = 0.25;
/** The most a dig may risk for a card that wins the game this turn
 * (`dig-win.ts`): found more often than not. One copy is clear of
 * Consultation's six from a library of thirteen. */
export const WIN_RISK_MAX = 0.5;

/** A dig, as a card's effect spells it. */
export type Dig =
  | {
      readonly kind: "named";
      /** Exiled off the top before the reveal starts (Consultation's six). */
      readonly exiledFirst: number;
      /** A life lost for each card exiled on the way (Spoils of the Vault). */
      readonly lifeEach: boolean;
    }
  | { readonly kind: "until-taken" };

const stepsOf = (effect: EffectSpec): readonly EffectSpec[] => (effect.kind === "sequence" ? effect.effects : [effect]);

/** "You may put that card into your hand", however it's wrapped. */
function offersExiledCard(effect: EffectSpec): boolean {
  switch (effect.kind) {
    case "may":
      return effect.effect.kind === "move-exiled-this-way" && effect.effect.to === "hand";
    case "conditional":
      return offersExiledCard(effect.then);
    case "sequence":
      return effect.effects.some(offersExiledCard);
    default:
      return false;
  }
}

/** The dig the steps after a name is chosen are, if they are one. */
export function namedDigIn(then: EffectSpec | undefined): Dig | null {
  if (then === undefined) return null;
  const steps = stepsOf(then);
  let exiledFirst = 0;
  for (const [index, step] of steps.entries()) {
    if (step.kind === "exile-from-library" && step.whose === undefined && step.fromBottom !== true) {
      if (typeof step.amount !== "number") return null;
      exiledFirst += step.amount;
      continue;
    }
    if (step.kind !== "reveal-until") continue;
    if (step.whose !== undefined || step.put !== "hand" || step.filter.hasName !== CHOSEN_CARD_NAME) return null;
    const lifeEach = steps.slice(index + 1).some((later) => {
      if (later.kind !== "lose-life") return false;
      const amount: unknown = later.amount;
      return typeof amount === "object" && amount !== null && "thisWay" in amount && amount.thisWay === "exiled";
    });
    return { kind: "named", exiledFirst, lifeEach };
  }
  return null;
}

/** The dig `effect` is, if it is one. */
export function digOf(effect: EffectSpec | null | undefined): Dig | null {
  if (effect === null || effect === undefined) return null;
  if (effect.kind === "choose-card-name") return effect.chooser === undefined ? namedDigIn(effect.then) : null;
  if (effect.kind === "repeat") {
    const steps = stepsOf(effect.effect);
    const exiles = steps.some((step) => step.kind === "exile-from-library" && step.whose === undefined);
    return exiles && steps.some(offersExiledCard) ? { kind: "until-taken" } : null;
  }
  return null;
}

/** The dig `def`'s spell is, or one of its activated abilities (Divining
 * Witch). */
export function digOfCard(def: CardDefinition): Dig | null {
  const spell = digOf(def.effect);
  if (spell !== null) return spell;
  for (const ability of def.activated) {
    const found = digOf(ability.effect);
    if (found !== null) return found;
  }
  return null;
}

/** The chance that all `copies` of a card lie in the top `top` cards of a
 * library of `size`. */
function allWithin(copies: number, top: number, size: number): number {
  if (copies > top) return 0;
  let chance = 1;
  for (let i = 0; i < copies; i += 1) chance *= (top - i) / (size - i);
  return chance;
}

/** What `quality` says of each library card: how much the hand wants it. */
export type Quality = (id: ObjectId) => number;

/** One name a library holds. */
interface Named {
  readonly name: string;
  readonly copies: number;
  /** The copy nearest the top, which says nothing a bot may use: one to
   * read the card by. */
  readonly card: ObjectId;
  readonly quality: number;
}

function namesIn(state: GameState, library: readonly ObjectId[], quality: Quality): Named[] {
  const byName = new Map<string, { copies: number; card: ObjectId; quality: number }>();
  for (const id of library) {
    const name = state.objects[id]?.cardName;
    if (name === undefined) continue;
    const seen = byName.get(name);
    if (seen === undefined) byName.set(name, { copies: 1, card: id, quality: quality(id) });
    else seen.copies += 1;
  }
  return [...byName.entries()].map(([name, each]) => ({ name, ...each }));
}

type NamedDig = Extract<Dig, { kind: "named" }>;

/** The chance a named dig for a card with `copies` in a library of `size`
 * loses the game outright: every copy in the cards exiled first, or, at a
 * life a card, none among as many cards as we have `life`. The greater. */
function ruinChance(dig: NamedDig, copies: number, size: number, life: number): number {
  const missed = allWithin(copies, Math.min(dig.exiledFirst, size), size);
  if (!dig.lifeEach) return missed;
  const deep = size - life;
  return Math.max(missed, deep < copies ? 0 : allWithin(copies, deep, size));
}

/**
 * The names in `player`'s library a named dig finds with at most `risk` of
 * losing the game on the way, whatever it leaves of the library: what a card
 * that wins the game this turn is looked for among (`dig-win.ts`).
 */
export function namesWithinRisk(
  state: GameState,
  player: PlayerId,
  dig: NamedDig,
  risk: number,
): { readonly name: string; readonly card: ObjectId }[] {
  const library = state.zones.perPlayer[player]?.library ?? [];
  const life = state.players[player]?.life ?? 0;
  return namesIn(state, library, () => 0)
    .filter((named) => ruinChance(dig, named.copies, library.length, life) <= risk)
    .map(({ name, card }) => ({ name, card }));
}

/** A name to dig for, and what finding it is worth. */
export interface DigPick {
  readonly name: string;
  /** The card's quality in hand (`hand-worth.ts`). */
  readonly quality: number;
  /** Whether the dig is safe for it — see the module comment. With none
   * safe, the pick is the name the library holds most copies of. */
  readonly safe: boolean;
}

/**
 * The name a named dig should choose from `player`'s library: the card the
 * hand most wants among the safe ones, more copies first on a tie; with none
 * safe, the name it holds most of, which is the least likely to be missed.
 * `null` with an empty library.
 */
export function nameToDigFor(
  state: GameState,
  player: PlayerId,
  dig: NamedDig,
  quality: Quality,
): DigPick | null {
  const library = state.zones.perPlayer[player]?.library ?? [];
  const size = library.length;
  const life = state.players[player]?.life ?? 0;
  const names = namesIn(state, library, quality);
  if (names.length === 0) return null;
  const first = Math.min(dig.exiledFirst, size);
  const safe = (named: Named): boolean => {
    if (ruinChance(dig, named.copies, size, life) > RISK_MAX) return false;
    // Every copy among the cards exiled first or the last there are: missed,
    // or found with too few left to last the game.
    if (allWithin(named.copies, Math.min(first + LEFT_MIN, size), size) > RISK_MAX) return false;
    // The copies spread evenly through what the first exile leaves: the
    // first of them a (k+1)th of the way down.
    const before = (size - first - named.copies) / (named.copies + 1);
    return !dig.lifeEach || before <= LIFE_SHARE * life;
  };
  const byName = (a: Named, b: Named): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const wanted = names.filter(safe).sort((a, b) => b.quality - a.quality || b.copies - a.copies || byName(a, b));
  if (wanted[0] !== undefined) return { name: wanted[0].name, quality: wanted[0].quality, safe: true };
  const most = [...names].sort((a, b) => b.copies - a.copies || byName(a, b))[0];
  return { name: most.name, quality: most.quality, safe: false };
}

/** The best card `player`'s library holds, by `quality`; 0 for an empty one. */
function bestIn(state: GameState, player: PlayerId, quality: Quality): number {
  let best = 0;
  for (const id of state.zones.perPlayer[player]?.library ?? []) best = Math.max(best, quality(id));
  return best;
}

/**
 * What an until-taken dig expects to find: {@link TAKE_SHARE} of the best
 * card in the library, or an average card once the library is down to
 * {@link TAKE_ANY_AT} (it takes the first card offered there).
 */
export function untilTakenQuality(state: GameState, player: PlayerId, quality: Quality): number {
  const size = state.zones.perPlayer[player]?.library.length ?? 0;
  if (size === 0) return 0;
  return size <= TAKE_ANY_AT ? 1 : Math.max(1, TAKE_SHARE * bestIn(state, player, quality));
}

/**
 * Whether an until-taken dig should take `offered`, the card it just exiled
 * (Tainted Pact's "you may put that card into your hand").
 *
 * Yes at {@link TAKE_SHARE} of the best card still in the library, less the
 * chance the next card ends the dig with nothing (it shares a name with one
 * already exiled this way: `exiled`, `offered` among them). Yes to anything
 * once the library is down to {@link TAKE_ANY_AT}, or is empty.
 */
export function takesOffered(
  state: GameState,
  player: PlayerId,
  offered: ObjectId,
  exiled: readonly ObjectId[],
  quality: Quality,
): boolean {
  const library = state.zones.perPlayer[player]?.library ?? [];
  if (library.length <= TAKE_ANY_AT) return true;
  const gone = new Set(exiled.map((id) => state.objects[id]?.cardName));
  const ends = library.filter((id) => gone.has(state.objects[id]?.cardName)).length / library.length;
  return quality(offered) >= TAKE_SHARE * bestIn(state, player, quality) * (1 - ends);
}

/**
 * The card an until-taken dig of `player`'s is offering right now (Tainted
 * Pact's "you may put that card into your hand", asked as a one-mode
 * choice), with the dig's own card and every card it has exiled so far,
 * the offered one last.
 * `null` when that isn't what is being asked.
 */
export function offeredByDig(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
): { readonly source: ObjectId; readonly offered: ObjectId; readonly exiled: readonly ObjectId[] } | null {
  const awaiting = state.awaiting;
  if (awaiting?.kind !== "choose-modes" || awaiting.player !== player || awaiting.modes.length !== 1) return null;
  const offer = awaiting.modes[0]?.effect;
  if (offer?.kind !== "move-exiled-this-way" || offer.to !== "hand") return null;
  const name = state.objects[awaiting.source]?.cardName;
  if (name === undefined || !registry.has(name) || digOfCard(registry.get(name))?.kind !== "until-taken") return null;
  const exiled = thisWayEntries(state, "exiled").map((entry) => entry.object);
  const offered = exiled.at(-1);
  if (offered === undefined || state.objects[offered]?.owner !== player) return null;
  return { source: awaiting.source, offered, exiled };
}

/** The most the cards a spell exiles one at a time may come to, all told, for
 * it to cast them (Dance with Calamity's 13); `null` for any other spell. */
function pressedLimit(def: CardDefinition): number | null {
  const steps = def.effect?.kind === "sequence" ? def.effect.effects : [];
  for (const step of steps) {
    if (step.kind !== "conditional") continue;
    const condition = step.condition as {
      readonly kind?: unknown; readonly op?: unknown; readonly right?: unknown;
      readonly left?: { readonly aggregate?: unknown; readonly of?: unknown; readonly in?: { readonly thisWay?: unknown } };
    };
    if (
      condition.kind === "amounts" && condition.op === "lte" && typeof condition.right === "number" &&
      condition.left?.aggregate === "sum" && condition.left.of === "mana-value" && condition.left.in?.thisWay === "exiled"
    ) {
      return condition.right;
    }
  }
  return null;
}

/**
 * Whether to exile one more card, asked by a spell that casts them free only
 * while their mana values come to its limit or less (Dance with Calamity):
 * `null` when that isn't the question. Yes while the next card brings more
 * than it risks, over every card our library holds: its mana value if it
 * fits, all that is exiled already if it doesn't. Read from which cards the
 * library holds, never from their order.
 */
export function pressesOn(state: GameState, registry: CardRegistry, player: PlayerId): boolean | null {
  const awaiting = state.awaiting;
  if (awaiting?.kind !== "choose-modes" || awaiting.player !== player || awaiting.modes.length !== 1) return null;
  const offer = awaiting.modes[0]?.effect;
  if (offer?.kind !== "repeat" || offer.effect.kind !== "exile-from-library") return null;
  const name = state.objects[awaiting.source]?.cardName;
  const limit = name !== undefined && registry.has(name) ? pressedLimit(registry.get(name)) : null;
  if (limit === null) return null;
  const valueOf = (id: ObjectId): number => {
    const card = state.objects[id]?.cardName;
    const cost = card !== undefined && registry.has(card) ? registry.get(card).manaCost : null;
    return cost === null || cost === undefined ? 0 : manaValue(parseManaCost(cost));
  };
  const exiled = offer.progress === undefined ? [] : thisWayEntries(state, "exiled", offer.progress.outer);
  const total = exiled.reduce((sum, entry) => sum + valueOf(entry.object), 0);
  const gain = (state.zones.perPlayer[player]?.library ?? []).reduce((sum, id) => {
    const value = valueOf(id);
    return sum + (total + value <= limit ? value : -total);
  }, 0);
  return gain > 0;
}

/**
 * The chance an until-taken dig that turns every other card down reaches a
 * card named `name` before two cards of one name end it with nothing.
 *
 * Each other name is weighed alone and the chances multiplied: against a
 * name with a card already exiled, the wanted card has to come before any
 * of its copies in the library; against one with none exiled, before the
 * second. One, then, in a library of all different names; 2 in 11 with ten
 * Swamps in it.
 */
export function reachChance(state: GameState, player: PlayerId, exiled: readonly ObjectId[], name: string): number {
  const gone = new Set(exiled.map((id) => state.objects[id]?.cardName));
  if (gone.has(name)) return 0;
  const copies = new Map<string, number>();
  for (const id of state.zones.perPlayer[player]?.library ?? []) {
    const each = state.objects[id]?.cardName;
    if (each !== undefined) copies.set(each, (copies.get(each) ?? 0) + 1);
  }
  const wanted = copies.get(name) ?? 0;
  if (wanted === 0) return 0;
  let chance = 1;
  for (const [each, count] of copies) {
    if (each === name) continue;
    if (gone.has(each)) chance *= wanted / (wanted + count);
    else if (count >= 2) chance *= 1 - (count / (count + wanted)) * ((count - 1) / (count + wanted - 1));
  }
  return chance;
}
