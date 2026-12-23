/**
 * Reading a spell that makes token copies of what it targets (Doppelgang's
 * "for each of X target permanents, create X tokens that are copies of that
 * permanent", Rite of Replication): what is copied, how many times. The set
 * is chosen by `enter-together.ts`.
 *
 * Targets are ranked for a search by what each is worth to destroy, and a
 * group of them was tried as the best one, two, three of that ranking. Neither
 * fits a copy. A ranking by size puts legends first, where all but one copy of
 * a legend goes at once (rule 704.5j), and the body before the permanent whose
 * entering matters. With mana for X = 3 on a table of engines the bot copied
 * Consecrated Sphinx, Terror of the Peaks and Etali, and with Massacre Wurm in
 * the Sphinx's place the same spell won that turn (the user: "how do they
 * handle a 3-4 x dopplegang on a complex board", 2026-12-16).
 */

import type { CardRegistry } from "../cards/card-registry.js";
import type { CardDefinition } from "../cards/define.js";
import type { CopyExceptions } from "../characteristics-patch.js";
import { exemptFromLegendRule } from "../characteristics.js";
import type { EffectSpec } from "../effects.js";
import { supertypesOf } from "../filter.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { printedCardName } from "../state.js";
import type { GameState } from "../state.js";

/** What a copy effect's "except …" says of the legend rule. */
type LegendExceptions = Pick<CopyExceptions<unknown>, "name" | "removeSupertypes" | "legendRuleOff">;

/** The first "create a token that's a copy of target …" in an effect. */
function copyMade(effect: unknown): { readonly count?: unknown; readonly exceptions?: LegendExceptions } | null {
  if (effect === null || typeof effect !== "object") return null;
  if (Array.isArray(effect)) {
    for (const each of effect) {
      const found = copyMade(each);
      if (found !== null) return found;
    }
    return null;
  }
  const node = effect as { readonly kind?: unknown; readonly of?: unknown };
  if (node.kind === "create-token-copy" && typeof node.of === "number") return effect;
  return copyMade(Object.values(effect));
}

/** Whether a spell makes token copies of something it targets. */
export function copiesATarget(def: CardDefinition): boolean {
  return (def.types.includes("instant") || def.types.includes("sorcery")) && copyMade(def.effect) !== null;
}

/** The copies an effect makes of each target when `n` are chosen: X where the
 * targets are X too (Doppelgang), else the number it says. */
export function copiesOfEach(effect: EffectSpec | null | undefined, n: number): number {
  const count = copyMade(effect)?.count ?? 1;
  return typeof count === "number" ? count : n;
}

/** What the copies an effect makes of its targets are "except …". */
export function copyExceptions(effect: EffectSpec | null | undefined): LegendExceptions | undefined {
  return copyMade(effect)?.exceptions;
}

/**
 * Whether the legend rule (704.5j) lets only one of the permanent `id` and a
 * copy of it stay with `me`, or one of two copies: it is legendary, as it is
 * and not as printed (a Sakashima the Impostor copying a 2/10 is, rule 707.9b,
 * and so is a copy of it), and neither the copy's `exceptions` (Spark Double
 * isn't legendary, Sakashima the Impostor keeps its own name) nor anything on
 * the battlefield (Mirror Gallery, Sakashima of a Thousand Faces) says
 * otherwise. That last is asked of a permanent of ours alone: another player's
 * may be spared on their side and our copy of it not. v1 asked only whether it
 * is legendary, and Spark Double copied a Llanowar Elves beside our Krenko,
 * Mob Boss (2026-12-23).
 */
export function legendWouldGo(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  id: ObjectId,
  exceptions?: LegendExceptions,
): boolean {
  const object = state.objects[id];
  if (object === undefined || !registry.has(printedCardName(object))) return false;
  if (!supertypesOf(registry, object).includes("legendary")) return false;
  if (exceptions?.removeSupertypes?.includes("legendary") === true) return false;
  if (exceptions?.name !== undefined || exceptions?.legendRuleOff !== undefined) return false;
  return object.controller !== me || !exemptFromLegendRule(state, registry, id);
}
