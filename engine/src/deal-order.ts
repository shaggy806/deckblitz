/**
 * The deal a bot thinks on: the cards its seat can't see, in an order of the
 * bot's own (`bot/determinize.ts`'s `withHiddenCards`). Each card is keyed by
 * a hash of the deal's seed and its id, and lies in the order of those keys.
 *
 * A library shuffled in a look-ahead goes back into the same order
 * (`Game.shuffleLibraryOf`, by `GameState.dealtBy`). A shuffle of cards in an
 * unknown order is another unknown order, no likelier than the first, so what
 * was dealt stays as it was, and a card whose place was known goes to a place
 * nobody knows. What it saves is the comparison: two lines are weighed on the
 * same draws, but the one that searched the library drew other cards, and the
 * luck of those outweighed the land it had found. Sword of the Animist's was
 * declined twice in an attack, 55 to 45, for a deal that had Mantle of the
 * Ancients next (RRFT7-3 turn 32, 2026-12-22).
 */

import type { ObjectId } from "./primitives.js";

/** FNV-1a over `text`, then mixed, as an unsigned 32-bit number. */
export function dealHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // FNV-1a alone leaves the high bits, which the deal sorts by, to the
  // characters before the card's id: the same cards came first turn after
  // turn. On one Multiverse Reforged board (2026-11-25) Dack Fayden, Helping
  // Hand was the library's first creature in 42 turns of 200, three times
  // his share, so Jace's −3 read as giving creatures away every turn; a
  // land was the top card in 26, eleven times its share. Murmur3's
  // finaliser mixes every bit into every other.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** `ids` in the order the deal of `seed` has them. */
export function inDealtOrder(seed: string, ids: readonly ObjectId[]): ObjectId[] {
  return ids
    .map((id) => ({ id, key: dealHash(`${seed}:${id}`) }))
    .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1))
    .map(({ id }) => id);
}
