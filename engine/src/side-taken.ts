/**
 * The side a player took, where an object had each player choose one and its
 * other abilities speak of the players by it (rule 607.2d): "a Super Villain",
 * "each player in your clan". The choices are what a `note` with `by` keeps on
 * the object as its `chosenOnEnterBy` — the side is a word, and nothing more.
 */

import type { PlayerId } from "./primitives.js";

/**
 * Players named by the side they took, as a trigger's `who` and as an
 * effect's scope:
 * - `"chose:<word>"`: whoever's last choice is that word — "each Super Hero"
 *   is `"chose:Super Hero"` (Showdown of the Supers).
 * - `"chose-as-you"`: whoever chose what the ability's controller did, that
 *   player among them — "each player in your clan" (Goldengrave). Nobody
 *   while its controller has chosen nothing.
 * - `"chose-otherwise"`: everyone else — "a player not in your clan" — a
 *   player who has chosen nothing among them.
 *
 * Read off the object that keeps them, a permanent that has left as it last
 * was (rule 608.2h). A plane keeps them only while it's face up ("for as long
 * as this plane is face up"): once it's turned face down nobody is on any side.
 */
export type SideTaken = `chose:${string}` | "chose-as-you" | "chose-otherwise";

export function isSideTaken(who: string): who is SideTaken {
  return who === "chose-as-you" || who === "chose-otherwise" || who.startsWith("chose:");
}

/** Whether `player` is one of those `side` names, from `you`'s side, by the
 * choices an object keeps (none when it keeps none). */
export function tookSide(
  side: SideTaken,
  player: PlayerId,
  you: PlayerId,
  choices: readonly { readonly player: PlayerId; readonly option: string }[] | undefined,
): boolean {
  const chosenBy = (id: PlayerId): string | undefined => choices?.find((choice) => choice.player === id)?.option;
  const theirs = chosenBy(player);
  if (side === "chose-as-you") return theirs !== undefined && theirs === chosenBy(you);
  if (side === "chose-otherwise") return theirs === undefined || theirs !== chosenBy(you);
  return theirs === side.slice("chose:".length);
}
