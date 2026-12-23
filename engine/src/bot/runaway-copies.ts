// A copy that would bury the game, left out of what a bot weighs.
//
// Exalted Sunborn doubles the tokens its controller makes, and "populate" can
// copy one: with three out it makes eight more, and the next token made after
// that is two thousand. Each is a permanent of its own where its abilities
// can't share one stack, and Nesting Dovehawk's hears every other enter: four
// million triggers, and the room stands still (the bots' own Family Matters
// deck, 2026-12-23). A look-ahead can be cut short; the game itself can't be.
// The search saw only a bigger board, and took it whenever its looks ended in
// time. `docs/bot-gaps.md`, "A thousand tokens that each hear the others enter".

import type { CardRegistry } from "../cards/card-registry.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { rulesTextName } from "../state.js";

/** The most one token made next may come to before the copy is left alone. */
const TOKENS_AT_ONCE = 256;

/** How many times over `id` has its controller make each token. */
function multiplies(state: GameState, registry: CardRegistry, id: ObjectId): number {
  const object = state.objects[id];
  if (object === undefined || !registry.has(rulesTextName(object))) return 1;
  let times = 1;
  for (const { replacement } of registry.get(rulesTextName(object)).static) {
    if (replacement?.event !== "would-create-token" || replacement.instead === undefined || !("modify" in replacement.instead)) continue;
    const by = (replacement.instead.modify as { readonly times?: unknown }).times;
    if (typeof by === "number") times *= by;
  }
  return times;
}

/**
 * Of `eligible`, what may be copied as the pending choice asks ("populate"),
 * without the token doublers a copy of which would have the next token come
 * out in the hundreds. `eligible` itself for every other choice, and where
 * nothing else could be chosen.
 */
export function withoutRunawayCopies(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  eligible: readonly ObjectId[],
): readonly ObjectId[] {
  const awaiting = state.awaiting;
  if (awaiting?.kind !== "choose-permanents" || awaiting.then.kind !== "create-token-copy") return eligible;
  let now = 1;
  for (const id of state.zones.shared.battlefield) {
    if (state.objects[id]?.controller === me) now *= multiplies(state, registry, id) ** (state.objects[id].stackCount ?? 1);
  }
  const kept = eligible.filter((id) => {
    const each = multiplies(state, registry, id);
    // `now` copies enter, and each multiplies the next token by `each`.
    return each === 1 || now * each ** now <= TOKENS_AT_ONCE;
  });
  return kept.length > 0 ? kept : eligible;
}
