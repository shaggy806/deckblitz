/**
 * A search of our own library that can only come up empty.
 *
 * A seat knows its own deck, so it knows which cards are still in its library
 * (never their order): a tutor for a card that isn't there is a card spent for
 * nothing, and a fetch land cracked for one is a land. v2 with time to search
 * sees the card gone and nothing back; what didn't see it was everything that
 * casts without playing the move out: v1, which is v2's answer when its clock
 * runs out, and the shortcut that cracks a fetch land unsearched. Asked on a
 * board each (2026-12-16), v1 cast Mausoleum Secrets with no creature card in
 * its graveyard, Rampant Growth and Cultivate with no basic land left, Open
 * the Armory with no Equipment, and both bots cracked Evolving Wilds and
 * Windswept Heath. Found looking for the siblings of the user's Liliana game
 * (352VY-1 turn 21, `docs/bot-misplays.md`), where a tutor found nothing.
 *
 * **It says so only when it is certain.** A clause of the filter that can't
 * be read before the spell is paid for (the mana value of what Birthing Pod
 * sacrifices, X, what a source has chosen) is left out, so what is asked is
 * looser than what the search will ask: where even that fits no card, the
 * search fits none. An effect that does anything besides search is never
 * empty, whatever it finds.
 */

import type { CardRegistry } from "../cards.js";
import type { CountSpec } from "../cards/define.js";
import { countValue } from "../characteristics.js";
import type { EffectSpec } from "../effects.js";
import { isDynamicOperand, matchesFilter, type CardFilter, type NumCompare } from "../filter.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** The clauses that read nothing but the card itself. */
const OF_THE_CARD: ReadonlySet<string> = new Set([
  "type",
  "types",
  "typesAnyOf",
  "notTypes",
  "supertype",
  "notSupertype",
  "subtype",
  "subtypes",
  "notSubtypes",
  "name",
  "notName",
  "colors",
  "colorless",
  "multicolored",
  "keyword",
  "hasKeyword",
]);

/** Those that compare a number of the card's with one that may not be. */
const COMPARED: ReadonlySet<string> = new Set(["manaValue", "power", "toughness"]);

/** Whether `compare` can be answered now: against a number, or a count of what
 * is on the battlefield or in a graveyard (Beseech the Queen's lands,
 * Mausoleum Secrets' creature cards). */
function countedNow(compare: NumCompare): boolean {
  if (compare.n === "x") return false;
  if (!isDynamicOperand(compare.n)) return true;
  if (!("amount" in compare.n) || compare.n.forItsController === true) return false;
  const amount: unknown = compare.n.amount;
  return typeof amount === "object" && amount !== null && ("countOf" in amount || "countInGraveyard" in amount);
}

/** `filter` with every clause that can't be read now left out: a filter that
 * fits at least the cards `filter` will. */
function loosened(filter: CardFilter): CardFilter {
  const kept: Record<string, unknown> = {};
  for (const [key, clause] of Object.entries(filter)) {
    if (clause === undefined) continue;
    if (OF_THE_CARD.has(key)) kept[key] = clause;
    else if (COMPARED.has(key) && countedNow(clause as NumCompare)) kept[key] = clause;
    else if (key === "anyOf") kept[key] = (clause as readonly CardFilter[]).map(loosened);
  }
  return kept as CardFilter;
}

/** The filters of the searches `effect` is made of, loosened, or `null` when
 * it isn't only searches of its controller's own library. */
function ownSearches(effect: EffectSpec): readonly CardFilter[] | null {
  if (effect.kind === "shuffle-library") return [];
  if (effect.kind === "sequence") {
    const parts = effect.effects.map(ownSearches);
    return parts.some((part) => part === null) ? null : parts.flatMap((part) => part ?? []);
  }
  if (effect.kind !== "search-library") return null;
  const own =
    effect.who === undefined &&
    effect.whose === undefined &&
    effect.eachLibrary === undefined &&
    effect.outside === undefined &&
    effect.thenAlways !== true &&
    (effect.zones === undefined || effect.zones === "library");
  return own ? [loosened(effect.filter)] : null;
}

const known = new WeakMap<EffectSpec, readonly CardFilter[] | null>();

/** Whether `effect`, resolving for `me` as the board stands, is a search of
 * our own library, and nothing else, that no card there fits. */
export function findsNothing(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  effect: EffectSpec | null | undefined,
): boolean {
  if (effect === null || effect === undefined) return false;
  let searches = known.get(effect);
  if (searches === undefined) {
    searches = ownSearches(effect);
    known.set(effect, searches);
  }
  if (searches === null || searches.length === 0) return false;
  const library = state.zones.perPlayer[me]?.library ?? [];
  const amount = (spec: unknown): number => countValue(spec as CountSpec, state, registry, me);
  return searches.every((filter) => !library.some((id) => matchesFilter(state, registry, id, filter, { you: me, amount })));
}
