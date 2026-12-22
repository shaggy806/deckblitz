/**
 * How many creatures are about to enter under a player, a round of the table:
 * what a "whenever a creature you control enters" is worth hangs on it.
 *
 * Every such trigger (714 in the pool) was read as firing once a round, so
 * Purphoros was worth the same 10 points beside nothing, beside Norin the Wary,
 * who comes back every turn, and beside a deck making five tokens a turn. Once
 * is right on average: over 12,206 rounds of the kept games 1.01 creatures
 * entered under a player. But the round before says a good deal about the
 * next (2026-12-21):
 *
 * | last round            | 0    | 1    | 2    | 3    | 4    | 6    |
 * | creatures, next round | 0.64 | 1.14 | 1.77 | 2.41 | 3.04 | 3.21 |
 * | turns with one, next  | 0.51 | 0.75 | 1.03 | 2.39 | 3.24 |      |
 *
 * The line through the first is 0.66 + 0.48 a creature; two rounds back tells
 * no more than one, which is what the journal keeps. A trigger that fires once
 * a turn, however many enter, goes by the turns: a creature on three turns of
 * the last round or all four is something that comes back by itself.
 *
 * Never under once a round, though a quiet round is: that marks down every
 * such payoff on most boards, and two of the gate's removal spells no longer
 * thought Welcoming Vampire worth them. What this is for is the deck that
 * keeps them coming.
 */

import type { CardRegistry } from "../cards.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import type { JournalEntry } from "../journal.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** What is expected of the next round: creatures entering, and turns on which
 * at least one does. */
export interface Arrivals {
  readonly each: number;
  readonly turns: number;
}

/** What is expected of the creatures `filter` takes. */
export type ArrivalsOf = (filter: CardFilter | undefined) => Arrivals;

/** Once a round: a definition read with no game, and a deck's first turns,
 * which have shown nothing yet. */
const ONCE: Arrivals = { each: 1, turns: 1 };
export const ONCE_A_ROUND: ArrivalsOf = () => ONCE;

/** The rounds of the table before a player's own are read. */
const ROUNDS_UNREAD = 2;
/** The line above, and the most of last round it is read up to: past eight the
 * next round brought four or so. */
const EACH_WITH_NONE = 0.65;
const EACH_PER_CREATURE = 0.5;
const MOST_READ = 8;
/** The turns with a creature to expect, by how many the last round had. */
const TURNS_AFTER: readonly number[] = [1, 1, 1, 2.4, 3.2];

const memo = new WeakMap<readonly JournalEntry[], { readonly turn: number; readonly known: Map<PlayerId, Map<CardFilter | undefined, Arrivals>> }>();

/**
 * What creatures to expect under `player` in the next round, from the last one
 * on `state`'s journal: the turns before this one, so nothing a line being
 * weighed has done itself counts towards what it is weighed by.
 */
export function arrivalsUnder(state: GameState, registry: CardRegistry, player: PlayerId): ArrivalsOf {
  const entries = state.journal?.entries;
  const now = state.turn.number;
  const seats = state.turnOrder.filter((p) => state.players[p]?.hasLost !== true).length;
  if (entries === undefined || now <= ROUNDS_UNREAD * state.turnOrder.length) return ONCE_A_ROUND;
  let kept = memo.get(entries);
  if (kept === undefined || kept.turn !== now) memo.set(entries, (kept = { turn: now, known: new Map() }));
  const known = kept.known.get(player) ?? new Map<CardFilter | undefined, Arrivals>();
  kept.known.set(player, known);
  return (filter) => {
    const before = known.get(filter);
    if (before !== undefined) return before;
    let creatures = 0;
    const turns = new Set<number>();
    for (const entry of entries) {
      if (entry.kind !== "entered" || entry.player !== player || entry.turn >= now || entry.turn < now - seats) continue;
      const was = entry.was;
      if (was === undefined || entry.object === undefined || !was.types.includes("creature")) continue;
      if (filter !== undefined && !matchesFilter(state, registry, entry.object, filter, { you: player, snapshot: was })) continue;
      creatures += entry.count ?? 1;
      turns.add(entry.turn);
    }
    const found = {
      each: Math.max(1, EACH_WITH_NONE + EACH_PER_CREATURE * Math.min(MOST_READ, creatures)),
      turns: TURNS_AFTER[Math.min(turns.size, TURNS_AFTER.length - 1)]!,
    };
    known.set(filter, found);
    return found;
  };
}
