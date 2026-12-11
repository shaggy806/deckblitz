/**
 * Enumerating one target per slot, for bot candidate lists.
 *
 * Lives here for the same reason `subsets.ts` does: a decision module's
 * `candidates` needs it and nothing under `decisions/` may reach into
 * `bot/`. `bot/candidates.ts` re-exports it, so its own four uses — which
 * are about targeting a *spell being cast*, not answering a decision — are
 * untouched.
 */

import { concreteTargetSpecs, groupBounds, hasClosedGroup, isOptionalSpec, otherSlotConflict } from "../../target.js";
import type { TargetRef, TargetSpec } from "../../target.js";

/**
 * Every combination of one target per slot, breadth-first so the caps bite on
 * the later slots rather than starving the first one, and capped at `limit`.
 * A slot with no legal target yields nothing — the action isn't playable.
 */
export function targetCombos(
  optionLists: readonly (readonly TargetRef[])[],
  limit: number,
  specs: readonly TargetSpec[] = [],
): (TargetRef | null)[][] {
  if (optionLists.length === 0) return [[]];
  // A required slot with nothing to point at means the action isn't playable.
  // An optional one ("up to one target creature") just gets skipped.
  if (optionLists.some((options, i) => options.length === 0 && !isOptionalSpec(specs[i]))) {
    return [];
  }
  let combos: (TargetRef | null)[][] = [[]];
  // A group that isn't the last slot ends at an empty one (`targetSpans`),
  // and the slots after it sit past its members.
  const closed = hasClosedGroup(specs);
  const conflict = (extended: readonly (TargetRef | null)[]) =>
    otherSlotConflict(closed ? concreteTargetSpecs(specs, extended) : specs, extended);
  optionLists.forEach((options, i) => {
    // An "any number of" group (usually last) adds a few of its answers to
    // each combination rather than every subset: none, the best one, two,
    // three… (a prefix of the options, which the bots rank best first —
    // `aimOffer`) up to the group's `max` (Magma Opus's four), then each of
    // the rest alone. Prefixes come first because the cap bites: offered as
    // none, each alone and all of them, a seven-creature board cut "all of
    // them" off, and Curse of the Swine ("exile X target creatures") was
    // only ever cast for X of 1.
    const spec = specs[i];
    if (typeof spec === "object" && spec.kind === "any-number") {
      const end: readonly null[] = i < optionLists.length - 1 ? [null] : [];
      // The bounds of this combination: a `max` read from an earlier slot's
      // target is that target's (Reap's opponent).
      const tailsFor = (combo: readonly (TargetRef | null)[]): TargetRef[][] => {
        const { min, max } = groupBounds(spec, combo);
        const most = Number.isFinite(max) ? Math.min(max, options.length) : options.length;
        const prefixes = Array.from({ length: most }, (_, k) => options.slice(0, k + 1));
        // The same over the permanents alone: ranked, a player can sit
        // between two creatures, and Forked Bolt was then never offered the
        // two 1/1s its two points kill, only one Elf or an Elf and a player
        // on 40 (a probe, 2026-12-11).
        const objects = options.filter((ref) => ref.kind === "object");
        const objectPrefixes =
          objects.length === options.length
            ? []
            : Array.from({ length: Math.max(0, Math.min(most, objects.length) - 1) }, (_, k) => objects.slice(0, k + 2)).filter(
                (tail) => !prefixes.some((p) => p.length === tail.length && p.every((ref, j) => ref === tail[j])),
              );
        // None of them only where none is a number the group allows (not
        // Inferno Titan's "one, two, or three targets").
        return [[], ...prefixes, ...objectPrefixes, ...(most >= 1 ? options.slice(1).map((ref) => [ref]) : [])].filter(
          (tail) => tail.length >= min,
        );
      };
      const next: (TargetRef | null)[][] = [];
      for (const combo of combos) {
        for (const tail of tailsFor(combo)) {
          if (next.length >= limit) break;
          next.push([...combo, ...tail, ...end]);
        }
        if (next.length >= limit) break;
      }
      combos = next;
      return;
    }
    // Skipping is a real choice for an optional slot, so offer it alongside
    // the targets rather than only when there's nothing to point at.
    const choices: (TargetRef | null)[] = isOptionalSpec(specs[i])
      ? [...options, null]
      : [...options];
    const next: (TargetRef | null)[][] = [];
    for (const combo of combos) {
      for (const choice of choices) {
        if (next.length >= limit) break;
        const extended = [...combo, choice];
        // An "other than target n" relation is judged as each slot is
        // filled, so the cap never fills up with combos that break one — the
        // six slots of "up to six target permanents" would otherwise spend
        // it all on the first permanent chosen six times.
        if (conflict(extended) === null) next.push(extended);
      }
      if (next.length >= limit) break;
    }
    combos = next;
  });
  return combos;
}
