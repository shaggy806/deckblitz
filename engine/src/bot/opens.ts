/**
 * Moves worth nothing but what they open: an untap of a tapped permanent of
 * ours with a {T} ability to use again (Thousand-Year Elixir on Feldon of the
 * Third Path), or haste for one that has just come under our control
 * (Lightning Greaves). By what the turn comes to with nothing after them they
 * tie with passing, so the planner goes on from them to the moves they opened
 * whatever they score (`TurnPlanHooks.opens`, `turn-plan.ts`). With them the
 * untap that does nothing at all, which isn't a candidate; and which of our
 * permanents make a land worth holding for what is done before it.
 */

import type { ActivatedAbility } from "../abilities.js";
import type { Action } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { isLandfallPermanent } from "../controller.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameObject, GameState } from "../state.js";
import { textOf } from "./permanents.js";

/** The permanent that `move`, an activation of `ability`, does nothing but
 * untap; `null` for any other move. */
function untapTarget(state: GameState, move: Action, ability: ActivatedAbility | undefined): GameObject | null {
  if (move.type !== "activate-ability") return null;
  const effect = ability?.effect;
  if (effect?.kind !== "untap" || typeof effect.target !== "number") return null;
  const aimed = move.targets?.[effect.target];
  return aimed?.kind === "object" ? (state.objects[aimed.object] ?? null) : null;
}

/**
 * Whether `move` untaps something that isn't tapped: nothing, unless its cost
 * is worth paying for itself (a sacrifice, a planeswalker's plus) or something
 * of ours waits to be a target. The planner spent its simulations on Thousand-Year Elixir aimed at
 * six creatures standing untapped (9VZLY-1 turn 32, 2026-12-22).
 */
export function untapsNothing(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  move: Action,
  ability: ActivatedAbility | undefined,
): boolean {
  const target = untapTarget(state, move, ability);
  if (target === null || target.tapped || ability?.loyaltyCost !== undefined) return false;
  if (!Object.keys(ability?.cost ?? {}).every((part) => part === "mana" || part === "tap")) return false;
  return !state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object?.controller !== me) return false;
    const name = rulesTextName(object);
    return registry.has(name) && registry.get(name).triggered.some((t) => t.trigger.on === "becomes-target");
  });
}

/** Whether `move` lets us use a {T} ability of a permanent of ours, other than
 * for mana, that we couldn't before it. */
export function opensTapAbility(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  move: Action,
  ability: ActivatedAbility | undefined,
): boolean {
  if (move.type !== "activate-ability") return false;
  let target = untapTarget(state, move, ability);
  if (target !== null) {
    if (!target.tapped) return false;
  } else {
    if (ability?.effect?.kind !== "attach" || !givesHaste(state, registry, move.source)) return false;
    const aimed = move.targets?.[0];
    target = aimed?.kind === "object" ? (state.objects[aimed.object] ?? null) : null;
    if (target === null || !target.summoningSick || target.tapped) return false;
  }
  const name = rulesTextName(target);
  if (target.controller !== me || !registry.has(name)) return false;
  return registry.get(name).activated.some((a) => a.cost.tap === true && a.effect !== null && a.effect.kind !== "add-mana");
}

/** Whether what `source` is attached to has haste. */
function givesHaste(state: GameState, registry: CardRegistry, source: ObjectId): boolean {
  const name = state.objects[source]?.cardName;
  if (name === undefined || !registry.has(name)) return false;
  return registry.get(name).static.some((each) => {
    const { affects, grantKeywords } = each as {
      readonly affects?: { readonly scope?: unknown };
      readonly grantKeywords?: readonly unknown[];
    };
    return affects?.scope === "attached" && grantKeywords?.includes("haste") === true;
  });
}

/** The permanents of `me`'s that double something each time a land of theirs
 * enters (Tifa Lockhart, Mossborn Hydra), and so are worth more the more there
 * is to double as the land comes. */
export function doublersOnLand(state: GameState, registry: CardRegistry, me: PlayerId): ObjectId[] {
  const doubles = (effect: unknown): boolean => {
    if (effect === null || typeof effect !== "object") return false;
    const { doubling, kind } = effect as { readonly doubling?: unknown; readonly kind?: unknown };
    if (doubling === true || kind === "double-counters") return true;
    return Object.values(effect).some((part) => (Array.isArray(part) ? part.some(doubles) : doubles(part)));
  };
  return state.zones.shared.battlefield.filter((id) => {
    const object = state.objects[id];
    const def = object?.controller === me ? textOf(registry, object) : undefined;
    if (def === undefined || !isLandfallPermanent(registry, def.name)) return false;
    return def.triggered.some((t) => t.trigger.on === "enters-battlefield" && doubles(t.effect));
  });
}
