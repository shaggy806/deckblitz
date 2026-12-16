/**
 * Which permanents to put onto the battlefield together: what Doppelgang
 * copies, which two creatures Defense of the Heart finds.
 *
 * What is best alone isn't what is best together. Defense of the Heart in the
 * site owner's Ureni deck took Utvara Hellkite and Broodcaller Scourge, 40th
 * of the 351 pairs its library held by the bot's own scoring, where Miirym
 * beside Hellkite Courser (who brings the commander in to be copied) scored
 * five times as much (the user: "See how this works with defense of the heart
 * in my ureni deck", 2026-12-16).
 *
 * So each of the likeliest is played out alone, which says what one is worth
 * on this board, its entering included. Sets are built from those and from
 * what the synergy table (`entrance-table.ts`) says they are worth to each
 * other, a legend's copies counted as one that stays (rule 704.5j); the best
 * few are played out, and then one member at a time is swapped for the next
 * likeliest beside the rest, or one more added where there is room, for as
 * long as the search has time. The table only says where to look: every set
 * kept has been played.
 */

import type { TargetRef } from "../target.js";
import type { Paid } from "./entrance-table.js";

/** How many permanents are measured alone before any set is built (half as many
 * more at a time after, while there is time), and the most sets played out.
 * Replayed over 15 positions with every pair of a Ureni deck's creatures
 * scored, 12 found the best pair as often as all 27 did, in 25 playouts
 * rather than 45; 8 found it half as often. */
const MEASURED = 12;
const SETS_TRIED = 60;

/** Where what a set does turns on a shuffle (`EnteringSearch.again`): the sets
 * tried before the leading ones are played again, how many of those there are
 * by score and by what was expected of them, and over how many more shuffles.
 * Hellkite Courser and Miirym are the best pair of a Ureni deck's creatures on
 * 11 of 15 positions over sixteen shuffles, by about twice the next, and on one
 * shuffle came out anywhere from a third of that to half as much again, by
 * what two Urenis found in eight cards each. */
const SETS_BEFORE_AGAIN = 24;
const LEADING = 3;
const EXPECTED = 2;
const SHUFFLES = 4;

/** The sets built before the swaps that are played out, of the most that can
 * be copied. */
const BUILT = 4;

/** What a set that isn't lived through on one of those shuffles is taken as. */
const DIED = -500;

/** What a point of the table's (`Want.size`: a card is 2, a life a quarter) is
 * worth beside the evaluation's, for what happens as they enter and for what
 * stands after. Tuned with `BUILT` and `MEASURED` on 49 random boards of
 * popular cards with every set scored (2026-12-16): ten sets in, 23 to 32
 * points short of the best set where the search without the table is 53 to 63,
 * and 17 of the 20 wins there were, where it finds 12; the same on halves of
 * them tuned on one and read on the other. */
const ENTERING_POINT = 1;
const STANDING_POINT = 0.5;

export interface EnteringSearch {
  /** What may enter, the likeliest first. */
  readonly options: readonly TargetRef[];
  /** The most of them at once: what the mana pays for, or the card allows. */
  readonly most: number;
  /** How many of each enter when `n` are chosen: copies, or the card itself. */
  readonly copies: (n: number) => number;
  /** Whether only one copy of it stays: a legend. */
  readonly onlyOne: (ref: TargetRef) => boolean;
  /** About what one is worth, before any is played out. */
  readonly likely: (ref: TargetRef) => number;
  /** What one is worth over none. Only asked where there are sets to build. */
  readonly alone: (ref: TargetRef) => number | null;
  /** What the first is paid for the second entering beside it. */
  readonly paid: (there: TargetRef, entering: TargetRef) => Paid;
  /** What these score, or `null` where that can't be done, isn't
   * lived through, or there is no time left to say. */
  readonly play: (members: readonly TargetRef[]) => number | null;
  /** Out of time, or a win found: look no further. */
  readonly done: () => boolean;
  /** A set already played and not lived through, where `start` is none. */
  readonly fatal?: readonly TargetRef[];
  /** What these score on another shuffle, numbered from 1, where the cards
   * come from a library that is shuffled after: then the leading sets are
   * kept by their average. */
  readonly again?: (members: readonly TargetRef[], shuffle: number) => number | null;
}

interface EnteringSet {
  readonly members: readonly TargetRef[];
  readonly score: number;
}

/** The best set to put in together found from `start`, which has been
 * scored, or is none at what passing scores: `start` itself where nothing
 * beats it. */
export function chooseTogether(search: EnteringSearch, start: EnteringSet): EnteringSet {
  const { options, most } = search;
  const key = (ref: TargetRef): string => (ref.kind === "player" ? ref.player : ref.object);
  const at = new Map(options.map((ref, i) => [key(ref), i]));
  let best = start;
  const offer = (members: readonly TargetRef[], score: number | null): boolean => {
    if (score === null || score <= best.score) return false;
    best = { members, score };
    return true;
  };

  // What one is worth: guessed, until it is played out.
  const value = options.map(search.likely);
  const stays = options.map((ref) => (search.onlyOne(ref) ? 1 : Infinity));
  const pairs = new Map<number, Paid>();
  const paid = (i: number, j: number): Paid => {
    const slot = i * options.length + j;
    let known = pairs.get(slot);
    if (known === undefined) pairs.set(slot, (known = search.paid(options[i], options[j])));
    return known;
  };
  /** What `n` copies of it are worth, to themselves included. */
  const worth = (i: number, n: number): number => {
    const left = Math.min(n, stays[i]);
    const own = paid(i, i);
    return (
      value[i] * left + ENTERING_POINT * own.asItEnters * n * (n - 1) + STANDING_POINT * own.whileItStays * left * (left - 1)
    );
  };
  /** What `n` copies of each are worth to the other. */
  const link = (i: number, j: number, n: number): number => {
    const a = paid(i, j);
    const b = paid(j, i);
    const left = Math.min(n, stays[i]) * Math.min(n, stays[j]);
    // Another of the one for the other's being there: worth what it is.
    const again = (a.again * Math.max(0, value[j]) + b.again * Math.max(0, value[i])) * n * n;
    return again + ENTERING_POINT * (a.asItEnters + b.asItEnters) * n * n + STANDING_POINT * (a.whileItStays + b.whileItStays) * left;
  };
  const beside = (i: number, set: readonly number[], n: number): number =>
    set.reduce((sum, j) => (j === i ? sum : sum + link(i, j, n)), worth(i, n));

  // One copy of each, alone: the likeliest, by what it is and by the best
  // company it could have.
  const full = search.copies(most);
  const all = options.map((_ref, i) => i);
  const promise = all.map((i) => {
    const links = all.filter((j) => j !== i).map((j) => link(i, j, full)).sort((a, b) => b - a);
    return worth(i, full) + links.slice(0, most - 1).reduce((sum, l) => sum + Math.max(0, l), 0);
  });
  const inLine = [...all].sort((a, b) => promise[b] - promise[a]);
  const measured: number[] = [];
  const measure = (some: readonly number[]): void => {
    for (const i of some) {
      if (search.done()) return;
      const over = search.alone(options[i]);
      if (over === null) continue;
      value[i] = over;
      measured.push(i);
    }
  };
  if (most <= 1) {
    for (const i of inLine.slice(0, MEASURED)) {
      if (search.done()) break;
      offer([options[i]], search.play([options[i]]));
    }
    return best;
  }
  measure(inLine.slice(0, MEASURED));

  let left = search.again === undefined ? SETS_TRIED : SETS_BEFORE_AGAIN;
  // What every set not lived through had in it, and no set lived through did:
  // four Consecrated Sphinxes draw their maker to death under a Sheoldred, and
  // the likeliest sets all held one.
  let suspects: ReadonlySet<number> | null = null;
  const played = new Set<string>();
  const scored: { readonly set: readonly number[]; readonly score: number }[] = [];
  const name = (set: readonly number[]): string => [...set].sort((a, b) => a - b).join();
  const play = (set: readonly number[]): boolean => {
    if (left <= 0 || search.done() || played.has(name(set))) return false;
    left -= 1;
    played.add(name(set));
    const members = set.map((i) => options[i]);
    const score = search.play(members);
    if (score === null && !search.done()) suspects = new Set(suspects === null ? set : set.filter((i) => suspects?.has(i)));
    else if (score !== null && suspects !== null) suspects = new Set([...suspects].filter((i) => !set.includes(i)));
    if (score !== null) scored.push({ set, score });
    return offer(members, score);
  };
  if (start.members.length === 0 && search.fatal !== undefined) suspects = new Set(search.fatal.map((ref) => at.get(key(ref)) ?? -1));

  // The likeliest set: from each permanent, what is worth most beside what is
  // there already, until there are enough; the best of those not yet played.
  const likeliest = (size: number): readonly number[] | null => {
    const n = search.copies(size);
    const safe = measured.filter((i) => suspects?.has(i) !== true);
    const pool = safe.length >= size ? safe : measured;
    let best: { readonly set: readonly number[]; readonly total: number } | null = null;
    for (const seed of pool) {
      const set = [seed];
      let total = worth(seed, n);
      while (set.length < size) {
        let next = -1;
        let gain = -Infinity;
        for (const i of pool) {
          if (set.includes(i)) continue;
          const g = beside(i, set, n);
          if (g > gain) [next, gain] = [i, g];
        }
        if (next < 0) break;
        set.push(next);
        total += gain;
      }
      if (set.length === size && !played.has(name(set)) && (best === null || total > best.total)) best = { set, total };
    }
    return best === null ? null : best.set;
  };
  for (const [size, times] of [[most, BUILT], [most - 1, 1]]) {
    for (let k = 0; k < times && size >= 2; k += 1) {
      const set = likeliest(size);
      if (set === null || left <= 0 || search.done()) break;
      play(set);
    }
  }

  // One more of them, or one swapped for another, the least of the set first,
  // until nothing is better.
  const climb = (): void => {
    for (let moved = best.members.length > 0; moved && left > 0 && !search.done(); ) {
      moved = false;
      const tried = new Set<number>();
      for (;;) {
        const set = best.members.map((m) => at.get(key(m)) ?? -1);
        const n = search.copies(set.length);
        const next = measured
          .filter((i) => !tried.has(i) && !set.includes(i))
          .sort((a, b) => beside(b, set, n) - beside(a, set, n))[0];
        if (next === undefined || left <= 0 || search.done()) break;
        tried.add(next);
        if (set.length < most && play([...set, next])) {
          moved = true;
          continue;
        }
        const least = set.map((i, slot) => ({ slot, gives: beside(i, set, n) })).sort((a, b) => a.gives - b.gives);
        for (const { slot } of least) {
          if (play(set.map((i, s) => (s === slot ? next : i)))) {
            moved = true;
            break;
          }
        }
      }
    }
  };
  climb();
  // With time left, the next in line, measured and tried the same way.
  for (let from = MEASURED; from < inLine.length && left > 0 && !search.done(); from += MEASURED / 2) {
    measure(inLine.slice(from, from + MEASURED / 2));
    climb();
  }
  const { again } = search;
  if (again === undefined || scored.length < 2 || search.done()) return best;

  // The leading sets over more shuffles, each shuffle the same for all of them.
  const expected = (set: readonly number[]): number => {
    const n = search.copies(set.length);
    return set.reduce((sum, i, k) => sum + worth(i, n) + set.slice(k + 1).reduce((t, j) => t + link(i, j, n), 0), 0);
  };
  const byScore = [...scored].sort((a, b) => b.score - a.score).slice(0, LEADING);
  const byHope = [...scored].sort((a, b) => expected(b.set) - expected(a.set)).slice(0, EXPECTED);
  const leading = [...new Set([...byScore, ...byHope])].map(({ set, score }) => ({ set, sum: score }));
  let rounds = 1;
  for (let shuffle = 1; shuffle <= SHUFFLES; shuffle += 1) {
    const values = leading.map(({ set }) => (search.done() ? null : again(set.map((i) => options[i]), shuffle)));
    if (search.done()) break;
    leading.forEach((each, k) => {
      each.sum += values[k] ?? DIED;
    });
    rounds += 1;
  }
  const kept = leading.reduce((a, b) => (b.sum > a.sum ? b : a));
  return { members: kept.set.map((i) => options[i]), score: kept.sum / rounds };
}
