// How many *distinct* targets a spell has — what "for each target" cost
// modifications count (Hinata, Dawn-Crowned). Pure: no state, no registry, so
// the engine, the controllers and the bot can all ask the same questions.

import { anyNumberSlot, groupReadsX, hasClosedGroup, isOptionalSpec, xMultiple } from "./target.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import type { TargetRef, TargetSpec } from "./target.js";

/** The range of distinct-target counts a spell may be cast with and afford,
 * as a `cast-spell` `LegalAction` reports it. */
export interface TargetCountRange {
  readonly min: number;
  readonly max: number;
  /** How many tokens each compacted token stack among the options stands
   * for (`GameObject.stackCount`), keyed by the stack's object id — present
   * only when some option is one. A stack named in two slots is two targets,
   * not one: each slot is given its own token as the spell is cast
   * (`Game.lockInTargets`). */
  readonly copies?: TargetCopies;
  /** The slot the counted targets start at — an X-tied "any number of
   * target …" group's (`Game.xGroupOffer`), whose range is how many members
   * it has: a slot before it (Spinning Wheel Kick's "target creature you
   * control") is outside the count, even naming one of the members (rule
   * 115.3). Absent: every target counts. See {@link rangeTargetCount}. */
  readonly from?: number;
}

/** Token-stack sizes by object id, for the stacks among a spell's target
 * options (see {@link TargetCountRange.copies}). */
export type TargetCopies = Readonly<Record<string, number>>;

function refKey(ref: TargetRef): string {
  return ref.kind === "player" ? `p:${ref.player}` : `o:${ref.object}`;
}

function copiesOf(ref: TargetRef, copies: TargetCopies | undefined): number {
  return ref.kind === "object" ? (copies?.[ref.object] ?? 1) : 1;
}

/**
 * The number of different players and objects among `targets` — Hinata's
 * ruling: a spell aimed at one creature through two "target creature"s has
 * one target for her purposes, not two. Holes (a skipped optional slot) count
 * for nothing. A token stack (`copies`) named in several slots counts once
 * per slot, up to its size, since each slot gets a token of its own.
 */
export function distinctTargetCount(
  targets: readonly (TargetRef | null | undefined)[] | undefined,
  copies?: TargetCopies,
): number {
  const uses = new Map<string, { ref: TargetRef; n: number }>();
  for (const ref of targets ?? []) {
    if (ref === null || ref === undefined) continue;
    const key = refKey(ref);
    const entry = uses.get(key);
    if (entry === undefined) uses.set(key, { ref, n: 1 });
    else entry.n += 1;
  }
  let count = 0;
  for (const { ref, n } of uses.values()) count += Math.min(n, copiesOf(ref, copies));
  return count;
}

/** The targets `range` counts, distinct as `distinctTargetCount` counts
 * them: those from its `from` slot on, or all of them. */
export function rangeTargetCount(
  targets: readonly (TargetRef | null | undefined)[] | undefined,
  range: TargetCountRange,
): number {
  return distinctTargetCount(range.from === undefined ? targets : targets?.slice(range.from), range.copies);
}

/**
 * The fewest and most distinct targets a legal choice over these slots can
 * have. The fewest is a minimum cover of the *required* slots by targets (one
 * creature legal in two slots can fill both); the most is a maximum matching
 * of slots to targets over every slot, optional ones included. `null` when a
 * required slot has no option at all.
 */
export function targetCountBounds(
  options: readonly (readonly TargetRef[])[],
  specs: readonly TargetSpec[],
  copies?: TargetCopies,
): TargetCountRange | null {
  const required = options
    .map((_o, i) => i)
    .filter((i) => !isOptionalSpec(specs[i] ?? "creature"));
  if (required.some((i) => options[i].length === 0)) return null;

  // Minimum cover of the required slots: a DP over which of them are filled.
  // Slot counts are small (a handful), so 2^n states is nothing.
  const masks = new Map<string, number>();
  required.forEach((slot, bit) => {
    for (const ref of options[slot]) {
      // A token stack can't fill two slots as one target (each gets its own
      // token), so it covers one slot at a time.
      const key = copiesOf(ref, copies) > 1 ? `${refKey(ref)}#${slot}` : refKey(ref);
      masks.set(key, (masks.get(key) ?? 0) | (1 << bit));
    }
  });
  const full = (1 << required.length) - 1;
  const best: number[] = new Array<number>(full + 1).fill(Number.POSITIVE_INFINITY);
  best[0] = 0;
  for (let mask = 0; mask <= full; mask += 1) {
    if (!Number.isFinite(best[mask])) continue;
    for (const cover of masks.values()) {
      const next = mask | cover;
      if (next !== mask && best[mask] + 1 < best[next]) best[next] = best[mask] + 1;
    }
  }
  const min = best[full];

  // Maximum matching of slots to distinct targets (Kuhn's augmenting paths).
  // A token stack is as many targets as it has tokens.
  const keysOf = (ref: TargetRef): string[] => {
    const n = Math.min(copiesOf(ref, copies), options.length);
    return n > 1 ? Array.from({ length: n }, (_v, j) => `${refKey(ref)}#${j}`) : [refKey(ref)];
  };
  const owner = new Map<string, number>();
  const tryAssign = (slot: number, visited: Set<string>): boolean => {
    for (const key of options[slot].flatMap(keysOf)) {
      if (visited.has(key)) continue;
      visited.add(key);
      const holder = owner.get(key);
      if (holder === undefined || tryAssign(holder, visited)) {
        owner.set(key, slot);
        return true;
      }
    }
    return false;
  };
  let max = 0;
  for (let slot = 0; slot < options.length; slot += 1) {
    if (tryAssign(slot, new Set())) max += 1;
  }
  return { min, max: Math.max(min, max) };
}

/**
 * `chosen`, re-pointed until its distinct-target count lies inside `range`,
 * or `null` when that can't be done by these means. Too many: skip optional
 * slots, then aim a slot at a target another slot already has. Too few: fill
 * skipped optional slots, then move a doubled-up slot onto a fresh target.
 * Each change is kept only if it moves the count the right way (counted as
 * the engine counts it, token stacks included — `range.copies` — and from
 * `range.from` on). Drivers that
 * pick targets without reading costs (the fuzzer, the bots) run their choice
 * through this before echoing a `cast-spell` with a `targetCount`. An "any
 * number of target …" group (always last) is trimmed from its end or grown
 * from its options instead, as its members are chosen targets, not slots.
 */
export function fitTargetCount(
  chosen: readonly (TargetRef | null)[],
  options: readonly (readonly TargetRef[])[],
  specs: readonly TargetSpec[],
  range: TargetCountRange,
): (TargetRef | null)[] | null {
  const out = [...chosen];
  const count = () => rangeTargetCount(out, range);
  // A group that isn't the last slot (`targetSpans`): taken as chosen.
  if (hasClosedGroup(specs)) return count() >= range.min && count() <= range.max ? out : null;
  const group = anyNumberSlot(specs);
  if (group >= 0) {
    while (count() > range.max && out.length > group) out.pop();
    for (const o of options[group] ?? []) {
      if (count() >= range.min) break;
      const before = count();
      out.push(o);
      if (count() <= before) out.pop();
    }
    const n = count();
    if (n >= range.min && n <= range.max) return out;
    // A count of the group's members alone: the slots before it can't move it.
    if (range.from !== undefined) return null;
    // Still outside: the slots before the group, as below.
    const head = fitTargetCount(out.slice(0, group), options.slice(0, group), specs.slice(0, group), {
      ...range,
      min: Math.max(0, range.min - (n - distinctTargetCount(out.slice(0, group), range.copies))),
      max: Math.max(0, range.max - (n - distinctTargetCount(out.slice(0, group), range.copies))),
    });
    if (head === null) return null;
    const fitted = [...head, ...out.slice(group)];
    const total = distinctTargetCount(fitted, range.copies);
    return total >= range.min && total <= range.max ? fitted : null;
  }
  /** Point slot `i` at `ref` if that moves the count by `dir`; say whether. */
  const tryRef = (i: number, ref: TargetRef | null, dir: 1 | -1): boolean => {
    const before = count();
    const was = out[i];
    out[i] = ref;
    if ((count() - before) * dir > 0) return true;
    out[i] = was;
    return false;
  };
  for (let i = out.length - 1; i >= 0 && count() > range.max; i -= 1) {
    if (out[i] === null) continue;
    if (isOptionalSpec(specs[i] ?? "creature") && tryRef(i, null, -1)) continue;
    for (const o of options[i]) if (tryRef(i, o, -1)) break;
  }
  for (let i = 0; i < out.length && count() < range.min; i += 1) {
    for (const o of options[i]) if (tryRef(i, o, 1)) break;
  }
  const n = count();
  return n >= range.min && n <= range.max ? out : null;
}

/** An `{X}` spell's offered X ceilings by target count — see
 * `LegalAction` cast-spell's `xCost.maxXByTargetCount`. */
export interface XCostOffer {
  readonly maxX: number;
  readonly minX?: number;
  /** X is how many permanents to sacrifice, each taking some of the cost
   * off (`additionalCost.sacrificeReduces` — Dargo): a driver asks "how
   * many", and the least that pays is the cheapest in permanents. */
  readonly sacrifice?: true;
  /** X is how many counters to remove, each taking some of the cost off
   * (`additionalCost.reducesPerX` — Hierophant Bio-Titan): a driver asks
   * "how many counters", and the least that pays keeps the most counters. */
  readonly removesCounters?: true;
  readonly maxXByTargetCount?: readonly number[];
  readonly minXByTargetCount?: readonly number[];
  /** A spell that costs less if it targets something (`targetCostReduction`
   * — Torch Breath's "{2} less if it targets a blue permanent"): `maxX`
   * counts on that reduction, `maxXUnreduced` is the largest X without it,
   * and `reducingTargets` are the targets that earn it. Targets that earn
   * none cap X at `maxXUnreduced` — the cost is locked in with the targets
   * (rule 601.2f), so more would be refused. */
  readonly maxXUnreduced?: number;
  /** By id, a player's too (the one a Curse enchants — Infectious Curse). */
  readonly reducingTargets?: readonly (ObjectId | PlayerId)[];
  /** Targets that make the spell cost more (`targetedBySpellsCost`' mana —
   * Boreal Elemental's "{2} more"), and how far each one lowers the most X
   * can be: `maxX` is what's left with none of them chosen. */
  readonly targetTaxes?: readonly { readonly object: ObjectId; readonly x: number }[];
  /** With a number of targets tied to X (Thrive's "each of X target
   * creatures") and a tax on some of them: the most X there is mana for,
   * whatever their number. It is what a tax comes off, `maxXByTargetCount`
   * being the X each number allows. */
  readonly payableX?: number;
}

/** A part of a target's tax charged once however many chosen targets it
 * reaches — a "that target a Merfolk you control", `key`ed by what charges
 * it. */
export interface TargetTaxShare {
  readonly key: string;
  readonly generic: number;
}

/** Whether `targets` leave the spell affordable by what the offer says they
 * add (`LegalAction` cast-spell's `targetTaxes`): false when a driver should
 * pick something else, since the cast would be refused. Each tax is counted
 * once for each target it's on, its shared part once in all. And false where
 * their number needs an X (Thrive's "each of X target creatures") that what
 * they add leaves no mana for: `targetTaxes` is what is affordable at X = 0. */
export function targetsWithinTaxes(
  legal: {
    readonly targetTaxes?: TargetTaxBudget;
    /** The evidence the targets cost (`targetEvidence`), a budget of its own. */
    readonly targetEvidence?: TargetTaxBudget;
    readonly xCost?: XCostOffer;
    readonly targetCount?: TargetCountRange;
  },
  targets: readonly (TargetRef | null)[],
): boolean {
  if (!withinBudget(legal.targetTaxes, targets) || !withinBudget(legal.targetEvidence, targets)) return false;
  const { xCost, targetCount } = legal;
  return (
    xCost?.targetTaxes === undefined ||
    minXForTargets(xCost, targetCount, targets) <= maxXForTargets(xCost, targetCount, targets)
  );
}

/** What each target adds to one cost, and the most that can be paid. */
export interface TargetTaxBudget {
  readonly taxes: readonly { readonly object: ObjectId; readonly generic: number; readonly once?: readonly TargetTaxShare[] }[];
  readonly afford: number;
}

function withinBudget(offer: TargetTaxBudget | undefined, targets: readonly (TargetRef | null)[]): boolean {
  if (offer === undefined) return true;
  let total = 0;
  const once = new Map<string, number>();
  for (const tax of offer.taxes) {
    if (!targets.some((t) => t?.kind === "object" && t.object === tax.object)) continue;
    total += tax.generic;
    for (const share of tax.once ?? []) {
      total -= share.generic;
      once.set(share.key, share.generic);
    }
  }
  for (const share of once.values()) total += share;
  return total <= offer.afford;
}

/** The largest X payable with `targets` chosen, when the cost depends on how
 * many there are (Fireball); `xCost.maxX` otherwise. */
export function maxXForTargets(
  xCost: XCostOffer,
  range: TargetCountRange | undefined,
  targets: readonly (TargetRef | null)[],
): number {
  const byCount = xCost.maxXByTargetCount;
  const untaxed =
    byCount === undefined || range === undefined
      ? xCost.maxX
      : (byCount[rangeTargetCount(targets, range) - range.min] ?? 0);
  let payable = xCost.payableX ?? untaxed;
  for (const tax of xCost.targetTaxes ?? []) {
    if (targets.some((t) => t?.kind === "object" && t.object === tax.object)) payable -= tax.x;
  }
  const max = Math.max(0, Math.min(untaxed, payable));
  const reducing = xCost.reducingTargets;
  if (xCost.maxXUnreduced === undefined || reducing === undefined) return max;
  const earns = targets.some((t) => t != null && reducing.includes(t.kind === "object" ? t.object : t.player));
  return earns ? max : Math.min(max, xCost.maxXUnreduced);
}

/**
 * A cast's offer once `sacrifice` is what is given up for it: X no higher than
 * that leaves to pay (`sacrifice.maxX` — a Treasure sacrificed to Reshape
 * makes none of its mana). The offer itself where it leaves as much as any.
 */
export function castGiving<
  O extends { readonly sacrifice?: { readonly maxX?: Readonly<Record<ObjectId, number>> }; readonly xCost?: { readonly maxX: number } },
>(offer: O, sacrifice: ObjectId | undefined): O {
  const most = sacrifice === undefined ? undefined : offer.sacrifice?.maxX?.[sacrifice];
  if (most === undefined || offer.xCost === undefined || most >= offer.xCost.maxX) return offer;
  return { ...offer, xCost: { ...offer.xCost, maxX: most } };
}

/** The least X allowed with `targets` chosen: a target count tied to X
 * ("up to X target …" — Pest Infestation) needs X at least that count;
 * `xCost.minX` (or 0) otherwise. */
export function minXForTargets(
  xCost: XCostOffer,
  range: TargetCountRange | undefined,
  targets: readonly (TargetRef | null)[],
): number {
  const byCount = xCost.minXByTargetCount;
  if (byCount === undefined || range === undefined) return xCost.minX ?? 0;
  return byCount[rangeTargetCount(targets, range) - range.min] ?? 0;
}

/** The part of `range` still payable once X is `x`: the target counts whose
 * ceiling reaches it, and whose floor (a count tied to X) it reaches.
 * `range` itself when X doesn't trade off against the count; `null` when no
 * count allows that X. */
export function targetCountAtX(
  range: TargetCountRange,
  xCost: XCostOffer | undefined,
  x: number,
): TargetCountRange | null {
  const byCount = xCost?.maxXByTargetCount;
  if (byCount === undefined) return range;
  const floors = xCost?.minXByTargetCount;
  const counts = byCount.flatMap((ceiling, i) =>
    ceiling >= x && (floors?.[i] ?? 0) <= x ? [range.min + i] : [],
  );
  if (counts.length === 0) return null;
  return { ...range, min: counts[0], max: counts[counts.length - 1] };
}

/**
 * A modal spell's targets and X fitted together where its chosen modes hold
 * a group tied to X (Heliod's Intervention's "destroy X target artifacts",
 * Profane Command's "up to X target creatures"): the offer can't range the
 * count against X per mode, so a driver picks targets from the modes' specs
 * and fits them here. "Up to X" keeps at most `xCost.maxX` members and
 * needs X at least as many; "X target …" needs X exactly as many. `x` is
 * the X the driver would like (its most, by default), moved into what the
 * targets allow. `null` when no X fits (fewer members than `xCost.minX`
 * for an exact count). Specs without such a group come back as they are.
 */
export function fitModalXGroup(
  specs: readonly TargetSpec[],
  targets: readonly (TargetRef | null)[],
  xCost: XCostOffer | undefined,
  x?: number,
): { readonly targets: (TargetRef | null)[]; readonly xValue?: number } | null {
  if (!groupReadsX(specs)) return { targets: [...targets], ...(x !== undefined ? { xValue: x } : {}) };
  const group = anyNumberSlot(specs);
  const spec = specs[group];
  if (typeof spec !== "object" || spec.kind !== "any-number") return { targets: [...targets] };
  const most = xCost?.maxX ?? 0;
  const least = xCost?.minX ?? 0;
  const head = targets.slice(0, group);
  // One X allows (or asks for) this many members: "up to twice X" is 2.
  const upTo = xMultiple(spec.max);
  const atLeast = xMultiple(spec.min);
  const members = targets.slice(group).filter((t): t is TargetRef => t !== null).slice(0, most * (upTo ?? 1));
  const k = members.length;
  const lo = Math.max(least, upTo !== undefined ? Math.ceil(k / upTo) : 0);
  const hi = atLeast !== undefined ? Math.min(most, Math.floor(k / atLeast)) : most;
  if (lo > hi) return null;
  return { targets: [...head, ...members], xValue: Math.max(lo, Math.min(hi, x ?? most)) };
}
