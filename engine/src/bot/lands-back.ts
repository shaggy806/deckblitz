/**
 * Our lands a line has returned from the battlefield to our hand.
 *
 * The evaluation counts a land on the battlefield 4.5 and any card in hand 2,
 * so three lands returned to hand cost 7.5, though one land is played a turn
 * and the rest wait behind it: Kilo's seat paid Soratami Mirror-Mage's "return
 * three lands you control" twice to bounce one creature for a turn, down to no
 * lands with seven in hand (`docs/bot-misplays.md`, 2026-12-14).
 *
 * Read against the lands in play as the decision began, not off the hand: a
 * weight on every land in hand behind the first (`spareLands`, as this was
 * built first) also took a point off each land drawn, so a line that drew
 * cards was worth less whenever the cards dealt for the search were lands,
 * and a free Ancestral Vision was declined (the gate, 2026-12-21).
 */

import type { CardRegistry } from "../cards.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

/** The decision under way: whose it is, and their lands in play as it began. */
let began: { readonly player: PlayerId; readonly lands: ReadonlySet<ObjectId> } | null = null;

const isLand = (state: GameState, registry: CardRegistry, id: ObjectId): boolean => {
  const object = state.objects[id];
  return object !== undefined && registry.has(object.cardName) && registry.get(object.cardName).types.includes("land");
};

/** Run `decide`, one of `player`'s own decisions, with the lands they have in
 * play now read by {@link landsReturned}. Module state, as `withLibraryTop`'s
 * is, and the outermost call wins. */
export function withLandsInPlay<T>(state: GameState, registry: CardRegistry, player: PlayerId, decide: () => T): T {
  if (began !== null) return decide();
  const lands = state.zones.shared.battlefield.filter((id) => {
    const object = state.objects[id];
    return object?.controller === player && object.owner === player && isLand(state, registry, id);
  });
  began = { player, lands: new Set(lands) };
  try {
    return decide();
  } finally {
    began = null;
  }
}

/** How many lands in `player`'s hand were in play as the decision began, less
 * the one they can play next: none of it while another land waits there. */
export function landsReturned(state: GameState, registry: CardRegistry, player: PlayerId): number {
  if (began === null || began.player !== player || began.lands.size === 0) return 0;
  const lands = state.zones.perPlayer[player].hand.filter((id) => isLand(state, registry, id));
  const back = lands.filter((id) => began?.lands.has(id) === true).length;
  return Math.max(0, Math.min(back, lands.length - 1));
}
