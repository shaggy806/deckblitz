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
 *
 * **What a player can pay with** is added up here too ({@link manaOnBoard}),
 * for a ward, an attack tax or an {X}. Each of those had a count of its own,
 * and in most of them Sol Ring was one mana: a ward {2} read as more than two
 * Swamps and a Sol Ring could pay beside Go for the Throat, so the creature that
 * had it was aimed at last (2026-12-23).
 */

import { isManaAbility } from "../abilities.js";
import type { ActivatedAbility } from "../abilities.js";
import {
  computeCharacteristics,
  devotionOf,
  effectiveTypes,
  intrinsicManaColors,
  manaAbilitiesLostAt,
  staticConditionMet,
} from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition, StaticCondition } from "../cards/define.js";
import { hasSummoningSickness } from "../combat/eligibility.js";
import type { CardFilter } from "../filter.js";
import { matchesFilter } from "../filter.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { Color } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameObject, GameState } from "../state.js";
import { manaMade } from "../target-polarity.js";
import { untapsMissed } from "./held-tapped.js";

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

/** What `counts` comes to for the permanent `object` on this board. */
function counted(state: GameState, registry: CardRegistry, object: GameObject, counts: Counts): number {
  const you = object.controller;
  if (counts.kind === "counters") {
    return counts.counter === null ? Object.values(object.counters).reduce((n: number, c) => n + (c ?? 0), 0) : (object.counters[counts.counter] ?? 0);
  }
  if (counts.kind === "power") return Math.max(0, computeCharacteristics(state, registry, object.id).power);
  if (counts.kind === "devotion") return Math.max(...counts.colors.map((color) => devotionOf(state, registry, you, [color])));
  let made = 0;
  for (const other of state.zones.shared.battlefield) {
    if (matchesFilter(state, registry, other, counts.filter, { you })) made += state.objects[other]?.stackCount ?? 1;
  }
  return made;
}

/** The mana `id`, a permanent of `def`, makes a turn by counting something on
 * this board; `null` for one that counts nothing this reads. */
export function liveMana(state: GameState, registry: CardRegistry, id: ObjectId, def: CardDefinition): number | null {
  const live = liveManaOf(def);
  const object = state.objects[id];
  if (live === null || object === undefined) return null;
  let most = live.fixed;
  for (const counts of live.counts) most = Math.max(most, counted(state, registry, object, counts) - counts.cost);
  return Math.min(MOST, most);
}

/** One mana ability a permanent has on the battlefield: the mana it costs,
 * and what it makes or counts. */
interface ManaUse {
  readonly cost: number;
  readonly makes: number | Counts;
  readonly taps: boolean;
  /** What has to hold for it to be activated: Temple of the False God's five
   * lands, Fanatic of Rhonas's creature of 4 power. */
  readonly condition: StaticCondition | undefined;
  /** The counters it takes off its own permanent: Ramos, Dragon Engine's five. */
  readonly counters: { readonly kind: string; readonly count: number } | undefined;
  /** Nothing is given up but the permanent itself, or life: what a payment uses
   * by itself (`Game.manaSources`). Not an Ashnod's Altar, nor a Gemstone
   * Mine. */
  readonly byItself: boolean;
}

/** What a payment gives up by itself to use a mana ability (`tapOthers`: a
 * Springleaf Drum's creature). */
const GIVEN_BY_ITSELF: ReadonlySet<string> = new Set(["mana", "tap", "payLife", "tapOthers"]);

const usesByDef = new WeakMap<CardDefinition, readonly ManaUse[]>();

function manaUsesOf(def: CardDefinition): readonly ManaUse[] {
  let found = usesByDef.get(def);
  if (found === undefined) {
    // One that works from another zone isn't here: a Spirit Guide's. Nor is one
    // whose mana pays for some spells or abilities only (Mishra's Workshop, Helga,
    // Skittish Seer): no ward, tax or {X}.
    found = def.activated.flatMap((ability): ManaUse[] => {
      const { cost: asked, effect } = ability;
      if (ability.zone !== undefined || effect === null || !isManaAbility(ability)) return [];
      const only = effect.kind === "add-mana" ? effect.spendOnly : undefined;
      if (only !== undefined && only.notSpell === undefined && only.notCastFrom === undefined) return [];
      const cost = manaValue(parseManaCost(asked.mana ?? null));
      // An amount this can't read is one more than it costs.
      const live = effect.kind === "add-mana" && typeof effect.amount !== "number";
      const removed = asked.removeCounter;
      return [
        {
          cost,
          makes: countsOf(ability) ?? (live ? cost + 1 : manaMade(effect)),
          taps: asked.tap === true,
          condition: ability.condition,
          counters:
            removed === undefined || removed.from !== undefined || removed.orKinds !== undefined
              ? undefined
              : { kind: removed.kind, count: typeof removed.count === "number" ? removed.count : 1 },
          byItself:
            asked.tap === true &&
            Object.keys(asked).every((part) => GIVEN_BY_ITSELF.has(part) || (part === "sacrifice" && asked.sacrifice === "self")),
        },
      ];
    });
    usesByDef.set(def, found);
  }
  return found;
}

/** "This permanent doesn't untap during your untap step", said by itself with
 * no condition: Basalt Monolith, Grim Monolith, Mana Vault. Not the lands
 * that stay down only while they hold a depletion counter. */
export function staysTapped(def: CardDefinition): boolean {
  return def.static.some((a) => a.doesntUntap === true && a.affects.scope === "self" && a.condition === undefined);
}

/**
 * The mana `player` could pay with: `floating`, and what each of their
 * permanents makes used once as the board stands, by the text it has now and
 * what that counts. Of the untapped ones, or with `nextTurn` of all their next
 * turn finds untapped. One that costs mana to use (a Signet, Nykthos) is worth
 * what it adds where the rest pays for it.
 *
 * What a payment would find by itself, or with `most` the most it could come
 * to: whatever a mana ability gives up is given, and a land is one at least (a
 * fetch land finds one).
 */
export function manaOnBoard(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  { floating = 0, nextTurn = false, most = false }: { readonly floating?: number; readonly nextTurn?: boolean; readonly most?: boolean } = {},
): number {
  let mana = floating;
  const holds = (condition: StaticCondition, object: GameObject): boolean =>
    (nextTurn && condition.kind === "your-turn") || staticConditionMet(state, registry, object, condition, { includeSelf: true });
  // The permanents worth paying to use: what must be there, and what that adds.
  const paid: { readonly needs: number; readonly adds: number }[] = [];
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player || (object.tapped && !nextTurn)) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    const def = registry.get(name);
    if (object.tapped && (staysTapped(def) || untapsMissed(state, registry, object) > 0)) continue;
    const sick = !nextTurn && summoningSick(state, registry, object);
    // One for a basic land type (rule 305.6), its text's own gone or not: a
    // Gaea's Cradle under Blood Moon is a Mountain (305.7).
    let free = !sick && intrinsicManaColors(state, registry, object).length > 0 ? 1 : 0;
    let best: { readonly cost: number; readonly made: number } | undefined;
    for (const use of manaAbilitiesLostAt(state, registry, object) === null ? manaUsesOf(def) : []) {
      if ((use.taps && sick) || (!most && !use.byItself)) continue;
      if (use.counters !== undefined && (object.counters[use.counters.kind] ?? 0) < use.counters.count) continue;
      if (use.condition !== undefined && !holds(use.condition, object)) continue;
      const made = typeof use.makes === "number" ? use.makes : counted(state, registry, object, use.makes);
      if (use.cost === 0) free = Math.max(free, made);
      else if (best === undefined || made - use.cost > best.made - best.cost) best = { cost: use.cost, made };
    }
    if (most && free === 0 && !sick && effectiveTypes(state, registry, object).includes("land")) free = 1;
    const copies = object.stackCount ?? 1;
    mana += free * copies;
    // Used so, it isn't used for nothing.
    if (best !== undefined && best.made - best.cost > free) {
      paid.push({ needs: best.cost + free, adds: (best.made - best.cost - free) * copies });
    }
  }
  for (const { needs, adds } of paid.sort((a, b) => a.needs - b.needs)) if (mana >= needs) mana += adds;
  return mana;
}

/** Whether `object` is a creature whose {T} abilities wait a turn (rule 302.6). */
function summoningSick(state: GameState, registry: CardRegistry, object: GameObject): boolean {
  if (!hasSummoningSickness(object)) return false;
  const c = computeCharacteristics(state, registry, object.id);
  return c.types.includes("creature") && !c.keywords.has("haste");
}

/** Whether `def` makes mana only as its counters say, so that it makes none
 * until it has some: a Chalice, an Astral Cornucopia. */
export function makesManaByCounters(def: CardDefinition): boolean {
  const live = liveManaOf(def);
  return live !== null && live.fixed === 0 && live.counts.every((c) => c.kind === "counters");
}
