/**
 * The mana a permanent makes as the board stands, where its ability counts
 * something: Everflowing Chalice its charge counters, Priest of Titania the
 * Elves, Kami of Whispered Hopes its own power, Gaea's Cradle our creatures.
 *
 * `manaPerTurn` (`target-polarity.ts`) reads a card by its text and takes any
 * live amount for one mana. So a Chalice cast for nothing on turn one, with no
 * counter on it and none to come, was a mana rock like a Signet, and a Tidus
 * deck's made nothing all game (an EDHREC average deck, 2026-12-16); and a
 * Priest among five Elves was worth one of them.
 *
 * Only a `{T}` ability whose amount is one of the four kinds read here: for
 * any other the text's one mana stands.
 */

import { isManaAbility } from "../abilities.js";
import type { ActivatedAbility } from "../abilities.js";
import { computeCharacteristics, devotionOf } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import type { CardFilter } from "../filter.js";
import { matchesFilter } from "../filter.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { Color } from "../mana.js";
import type { ObjectId } from "../primitives.js";
import type { GameState } from "../state.js";

/** The most mana one permanent is counted for: past it there is seldom
 * anything to spend it on. */
const MOST = 6;

const COLORS: readonly Color[] = ["W", "U", "B", "R", "G"];

/** What a live amount counts, and the mana its ability costs to use. */
type Counts = { readonly cost: number } & (
  | { readonly kind: "counters"; readonly counter: string | null }
  | { readonly kind: "power" }
  | { readonly kind: "permanents"; readonly filter: CardFilter }
  | { readonly kind: "devotion"; readonly colors: readonly Color[] }
);

/** A definition's live mana abilities, and the most its others make. */
interface LiveMana {
  readonly counts: readonly Counts[];
  readonly fixed: number;
}

const byDef = new WeakMap<CardDefinition, LiveMana | null>();

function countsOf(ability: ActivatedAbility): Counts | null {
  const effect = ability.effect;
  if (effect?.kind !== "add-mana" || typeof effect.amount === "number" || effect.amount === undefined) return null;
  const cost = ability.cost.mana === null || ability.cost.mana === undefined ? 0 : manaValue(parseManaCost(ability.cost.mana));
  const amount = effect.amount as Readonly<Record<string, unknown>>;
  const keys = Object.keys(amount);
  if (amount.countersOn === "source" && keys.every((k) => k === "countersOn" || k === "counter")) {
    return { cost, kind: "counters", counter: typeof amount.counter === "string" ? amount.counter : null };
  }
  if (amount.powerOf === "source" && keys.length === 1) return { cost, kind: "power" };
  if (amount.countOf !== undefined && keys.length === 1) return { cost, kind: "permanents", filter: amount.countOf as CardFilter };
  if (typeof amount.devotionTo === "string" && keys.length === 1) {
    const color = amount.devotionTo as Color;
    return { cost, kind: "devotion", colors: COLORS.includes(color) ? [color] : COLORS };
  }
  return null;
}

function liveManaOf(def: CardDefinition): LiveMana | null {
  let found = byDef.get(def);
  if (found === undefined) {
    const taps = def.activated.filter((a) => a.cost.tap === true && a.cost.sacrifice === undefined && isManaAbility(a));
    const counts = taps.flatMap((a) => countsOf(a) ?? []);
    const others = taps.filter((a) => countsOf(a) === null);
    found = counts.length === 0 ? null : { counts, fixed: others.length > 0 ? 1 : 0 };
    byDef.set(def, found);
  }
  return found;
}

/** The mana `id`, a permanent of `def`, makes a turn by counting something on
 * this board; `null` for one that counts nothing this reads. */
export function liveMana(state: GameState, registry: CardRegistry, id: ObjectId, def: CardDefinition): number | null {
  const live = liveManaOf(def);
  const object = state.objects[id];
  if (live === null || object === undefined) return null;
  const you = object.controller;
  let most = live.fixed;
  for (const counts of live.counts) {
    let made = 0;
    if (counts.kind === "counters") {
      made = counts.counter === null ? Object.values(object.counters).reduce((n: number, c) => n + (c ?? 0), 0) : (object.counters[counts.counter] ?? 0);
    } else if (counts.kind === "power") {
      made = Math.max(0, computeCharacteristics(state, registry, id).power);
    } else if (counts.kind === "devotion") {
      made = Math.max(...counts.colors.map((color) => devotionOf(state, registry, you, [color])));
    } else {
      for (const other of state.zones.shared.battlefield) {
        if (matchesFilter(state, registry, other, counts.filter, { you })) made += state.objects[other]?.stackCount ?? 1;
      }
    }
    most = Math.max(most, made - counts.cost);
  }
  return Math.min(MOST, most);
}

/** Whether `def` makes mana only as its counters say, so that it makes none
 * until it has some: a Chalice, an Astral Cornucopia. */
export function makesManaByCounters(def: CardDefinition): boolean {
  const live = liveManaOf(def);
  return live !== null && live.fixed === 0 && live.counts.every((c) => c.kind === "counters");
}
