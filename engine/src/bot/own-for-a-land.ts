/**
 * A removal spell spent on a permanent of our own for the land it gives back:
 * Path to Exile, Erode and Assassin's Trophy, whose target's controller may
 * search for a basic.
 *
 * The evaluation prices an early land at six points and more, so on turn two
 * Weftstalker Ardent was cast and then Eroded for a tapped Mountain, two cards
 * for one land (kept game MXAKN-1 turn 6, 2026-12-28), and Path to Exile went
 * on a 1/1 token with four Plains in hand (DF6RY-1 turn 14). The removal is a
 * card, and an answer kept for something. On a permanent that is lost to us
 * all the same it is a land for nothing, and that is left to the search.
 */

import type { CardRegistry } from "../cards.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { goneAtEndStep } from "./gone-at-end-step.js";

/** Whether `effect` searches for a land that goes onto the battlefield. */
function findsALand(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  const node = effect as { readonly kind?: unknown; readonly destination?: unknown; readonly filter?: { readonly type?: unknown } };
  if (node.kind === "search-library") return node.destination === "battlefield" && node.filter?.type === "land";
  return Object.values(effect).some(findsALand);
}

/** How `effect` takes its first target off the battlefield, where the
 * target's controller may find a land for it; `null` for any other effect. */
function takenForALand(effect: unknown): "destroy" | "exile" | null {
  const parts = (effect as { readonly kind?: unknown; readonly effects?: unknown } | null | undefined)?.effects;
  if (!Array.isArray(parts)) return null;
  const taken = parts.find((part) => (part.kind === "destroy" || part.kind === "exile") && part.target === 0);
  const theirs = parts.some((part) => part.kind === "each-player-may" && part.who?.controllerOf === 0 && findsALand(part.effect));
  return taken !== undefined && theirs ? taken.kind : null;
}

/**
 * Whether casting the card named `name` at `target` only trades a permanent
 * of `me`'s, and the card, for a land. Not one we are losing anyway: an
 * opponent's spell or ability is on the stack, it is in a fight, the turn's end
 * takes it, or it is only borrowed. Nor one that is worth something as it dies.
 */
export function sellsOursForALand(state: GameState, registry: CardRegistry, me: PlayerId, name: string, target: ObjectId): boolean {
  if (!registry.has(name)) return false;
  const taken = takenForALand(registry.get(name).effect);
  const object = state.objects[target];
  if (taken === null || object === undefined || object.zone !== "battlefield" || object.controller !== me) return false;
  if (object.owner !== me || goneAtEndStep(state, registry, object)) return false;
  if (state.zones.shared.stack.some((id) => state.objects[id]?.controller !== me)) return false;
  const fighting = state.zones.shared.battlefield.some((id) => state.objects[id]?.blocking?.includes(target) === true);
  if (object.blocked || fighting || (object.blocking ?? []).length > 0) return false;
  const text = rulesTextName(object);
  const dies = registry.has(text) && registry.get(text).triggered.some((ability) => ability.trigger.on === "dies");
  return !(taken === "destroy" && dies);
}
