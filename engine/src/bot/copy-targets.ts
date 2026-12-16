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

import type { CardDefinition } from "../cards/define.js";
import type { EffectSpec } from "../effects.js";

/** The first "create a token that's a copy of target …" in an effect. */
function copyMade(effect: unknown): { readonly count?: unknown; readonly exceptions?: { readonly removeSupertypes?: readonly string[] } } | null {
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

/** Whether the copies aren't legendary, whatever is copied. */
export function copiesUnlegend(effect: EffectSpec | null | undefined): boolean {
  return copyMade(effect)?.exceptions?.removeSupertypes?.includes("legendary") === true;
}
