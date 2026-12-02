/**
 * Restrictions keyed to the other creatures in combat: "can't attack or block
 * alone" (Mogg Flunkies), "can only attack alone" (Master of Cruelties, Errantry),
 * "can't attack unless at least two other creatures attack" (Orcish Conscripts).
 * Rules 508.1c and 509.1b: each is a restriction on the whole declaration, read
 * as it's made and never again (the rulings: a creature whose companions leave
 * combat stays in it; a creature put onto the battlefield attacking doesn't count).
 *
 * The creatures counted are those one player declares, whatever each attacks
 * or blocks (the rulings), a token of a stack being a creature of its own.
 * The per-kind checks are `combat/attacking.ts`'s and `combat/blocking.ts`'s,
 * against their offers. This is what they share.
 */

import type { CombatWord } from "./rules.js";
import type { ObjectId } from "../primitives.js";

/** How many *other* creatures a creature may be declared beside. */
export interface CombatCompany {
  /** At least this many others. */
  readonly least: number;
  /** At most this many others: 0 is "alone". Absent: any number. */
  readonly most?: number;
  /** At least one of these must be declared beside it (Okk: "unless a
   * creature with greater power also attacks" — the eligible creatures of its
   * controller with greater power than it as the offer is made). Present
   * only on an offer's entry; `least` is then at least 1. */
  readonly joinedBy?: readonly ObjectId[];
  /** Why `joinedBy` is who it is, in a refusal's words: "a creature with
   * greater power" (Okk), "a black creature or green creature" (Scarred
   * Puma's `CantAttack.unlessJoinedBy`, `attackCompanyFor`). */
  readonly joinedFor?: string;
}

/** What `restrictions` ask of a creature's fellow attackers. `null`: nothing.
 * Okk's word asks for one more beside it here; who that may be is the
 * offer's (`withGreaterPowerCompanions`). */
export function attackCompanyOf(restrictions: ReadonlySet<CombatWord>): CombatCompany | null {
  const least = restrictions.has("cant-attack-unless-two-others")
    ? 2
    : restrictions.has("cant-attack-alone") || restrictions.has("cant-attack-unless-greater-power-joins")
      ? 1
      : 0;
  if (restrictions.has("can-only-attack-alone")) return { least, most: 0 };
  return least > 0 ? { least } : null;
}

/** What `restrictions` ask of a creature's fellow blockers. `null`: nothing. */
export function blockCompanyOf(restrictions: ReadonlySet<CombatWord>): CombatCompany | null {
  const least = restrictions.has("cant-block-unless-two-others")
    ? 2
    : restrictions.has("cant-block-alone") || restrictions.has("cant-block-unless-greater-power-joins")
      ? 1
      : 0;
  return least > 0 ? { least } : null;
}

/**
 * `company` with Okk's companions named (rules 508.1c, 509.1b: a restriction
 * on the whole declaration): of `candidates` (the creatures its controller
 * could declare beside it), those with greater power than it, `powerOf` read
 * as the declaration is made. `company` unchanged when `word` isn't one of
 * `restrictions`.
 */
export function withGreaterPowerCompanions(
  company: CombatCompany,
  restrictions: ReadonlySet<CombatWord>,
  word: "cant-attack-unless-greater-power-joins" | "cant-block-unless-greater-power-joins",
  self: ObjectId,
  candidates: readonly ObjectId[],
  powerOf: (id: ObjectId) => number,
): CombatCompany {
  if (!restrictions.has(word)) return company;
  const power = powerOf(self);
  return {
    ...company,
    joinedBy: candidates.filter((id) => id !== self && powerOf(id) > power),
    joinedFor: "a creature with greater power",
  };
}

/** Whether a creature with `company`, declared among `declared` (ids), has
 * one of its `joinedBy` beside it — true when it names none. */
export function joinedAsNeeded(company: CombatCompany | undefined, declared: ReadonlySet<ObjectId>): boolean {
  return company?.joinedBy === undefined || company.joinedBy.some((id) => declared.has(id));
}

/** Whether a creature with `company` may be one of `size` declared together. */
export function fitsCompany(company: CombatCompany | undefined, size: number): boolean {
  return size - 1 >= (company?.least ?? 0) && size - 1 <= (company?.most ?? Infinity);
}

/** One creature, or a token stack, that could be declared. */
export interface CompanyUnit {
  readonly id: ObjectId;
  readonly tokens: number;
  readonly company?: CombatCompany;
}

/** The tokens among `units` able to be one of `size` declared together. */
export function tokensFitting(units: readonly CompanyUnit[], size: number): number {
  return units.reduce((n, u) => n + (fitsCompany(u.company, size) ? u.tokens : 0), 0);
}

/** One creature, or a token stack, as a blocker its fellows could stand beside. */
export interface BlockerSeat {
  readonly blocker: ObjectId;
  readonly copies?: number;
  readonly canBlock: readonly ObjectId[];
}

/**
 * Whether `entry` could block with `least` other creatures blocking beside it,
 * out of `all` (the attackers `single` hold one creature each): the creatures
 * who could stand beside it on something. A creature that can only block the
 * attacker it would be alone on is no company (rule 509.1b).
 */
export function hasBlockCompany(
  entry: BlockerSeat,
  all: readonly BlockerSeat[],
  single: ReadonlySet<ObjectId>,
  least: number,
): boolean {
  // Its own other tokens are company too.
  const others = all.flatMap((e) =>
    e.blocker !== entry.blocker
      ? [e]
      : (e.copies ?? 1) > 1
        ? [{ ...e, copies: (e.copies ?? 1) - 1 }]
        : [],
  );
  return entry.canBlock.some((attacker) => {
    let beside = 0;
    const taken = new Set<ObjectId>(single.has(attacker) ? [attacker] : []);
    for (const other of others) {
      if (other.canBlock.some((a) => !single.has(a))) {
        beside += other.copies ?? 1;
        continue;
      }
      // Only attackers holding one: one token each, an attacker apiece.
      for (let token = 0; token < (other.copies ?? 1); token += 1) {
        const seat = other.canBlock.find((a) => !taken.has(a));
        if (seat === undefined) break;
        taken.add(seat);
        beside += 1;
      }
    }
    return beside >= least;
  });
}

/**
 * Those of `units` that can be declared at all: each in some group of a size
 * that everyone in it allows. A lone Mogg Flunkies can't, nor two Orcish
 * Conscripts with nothing else to go with them, so neither is offered, and no
 * requirement to attack or block reaches it (rule 508.1d, 509.1c: "without
 * disobeying any restrictions").
 */
export function ableInCompany(units: readonly CompanyUnit[], most?: number): ObjectId[] {
  // No group past "no more than N creatures can attack" (`combat/limits.ts`).
  const total = Math.min(most ?? Infinity, units.reduce((n, u) => n + u.tokens, 0));
  const able = new Set<ObjectId>();
  // Each size from 1 to `total` that enough tokens fit (`tokensFitting`)
  // makes every unit fitting it able. Which units fit a size changes only
  // where some unit's `least + 1` or `most + 2` falls, so between two such
  // breaks the tokens fitting are one number, and the sizes that work there
  // run from the break to that number: one interval a break, not one size
  // at a time — a stack of Krenko's goblins ran to trillions (bot:watch
  // seed 2, 2026-11-29).
  const breaks = new Set<number>([1]);
  for (const u of units) {
    breaks.add((u.company?.least ?? 0) + 1);
    if (u.company?.most !== undefined) breaks.add(u.company.most + 2);
  }
  const starts = [...breaks].filter((b) => b <= total).sort((a, b) => a - b);
  starts.forEach((from, i) => {
    const until = Math.min(total, (starts[i + 1] ?? Infinity) - 1);
    const upTo = Math.min(until, tokensFitting(units, from));
    if (upTo < from) return;
    for (const u of units) {
      const least = (u.company?.least ?? 0) + 1;
      const most = (u.company?.most ?? Infinity) + 1;
      if (Math.max(from, least) <= Math.min(upTo, most)) able.add(u.id);
    }
  });
  // Okk needs one of its `joinedBy` able too, and each one dropped may have
  // been another's only companion.
  for (let changed = true; changed; ) {
    changed = false;
    for (const u of units) {
      if (able.has(u.id) && u.company?.joinedBy !== undefined && !u.company.joinedBy.some((id) => able.has(id))) {
        able.delete(u.id);
        changed = true;
      }
    }
  }
  return units.filter((u) => able.has(u.id)).map((u) => u.id);
}
