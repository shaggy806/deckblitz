/**
 * What a permanent is, for the bots: as it stands on the battlefield, which is
 * not always what its card's front says. A land played by a card's back
 * (Kazandu Valley), a copy (Phantasmal Image as Young Pyromancer) and a card
 * turned over all keep that front as `GameObject.cardName`.
 */

import type { CardRegistry } from "../cards/card-registry.js";
import type { CardDefinition } from "../cards/define.js";
import { computeCharacteristics } from "../characteristics.js";
import type { PlayerId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
import { rulesTextName } from "../state.js";

/** The card whose text `object` has (`rulesTextName`): its abilities, as an
 * `abilityIndex` counts them. `undefined` for one the registry doesn't know. */
export function textOf(registry: CardRegistry, object: GameObject | undefined): CardDefinition | undefined {
  const name = object === undefined ? "" : rulesTextName(object);
  return registry.has(name) ? registry.get(name) : undefined;
}

/** How many lands `player` has on the battlefield. */
export function landsOut(state: GameState, registry: CardRegistry, player: PlayerId): number {
  return state.zones.shared.battlefield.reduce((count, id) => {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) return count;
    return computeCharacteristics(state, registry, id).types.includes("land") ? count + (object.stackCount ?? 1) : count;
  }, 0);
}
