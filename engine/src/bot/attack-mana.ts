/**
 * Mana made by attacking, not by connecting: a trigger on the attack itself
 * that adds mana or makes Treasures (Guild Artisan on Norin the Wary,
 * Professional Face-Breaker's kin), whatever is then blocked.
 *
 * With one out, "attack, then cast" and "cast, then attack" are different
 * turns, and the first is weak until the mana is spent: the plan kept its best
 * three openings and an attack with nothing cast after it was never one, so
 * Ephara, God of the Polis was cast first, which sent Norin away before he
 * could attack (P966V-1 turn 13, 2026-12-28).
 */

import { isManaAbility } from "../abilities.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import type { PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";

/** Whether `effect` adds mana, or makes a token that taps or is given up for it. */
function makesMana(registry: CardRegistry, effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  const node = effect as { readonly kind?: unknown; readonly token?: unknown };
  if (node.kind === "add-mana") return true;
  if (node.kind === "create-token" && typeof node.token === "string" && registry.has(node.token)) {
    if (registry.get(node.token).activated.some(isManaAbility)) return true;
  }
  return Object.values(effect).some((part) => makesMana(registry, part));
}

const known = new WeakMap<CardDefinition, boolean>();

/** Whether a permanent of `def` makes its controller mana as they attack: by
 * a trigger of its own, or by one it gives (Guild Artisan's). */
function manaAsWeAttack(registry: CardRegistry, def: CardDefinition): boolean {
  let found = known.get(def);
  if (found === undefined) {
    const given = def.static.flatMap((ability) => ability.grantsTriggered ?? []);
    found = [...def.triggered, ...given].some(
      (ability) =>
        /^attack/.test(ability.trigger.on) &&
        (ability.trigger as { readonly who?: unknown }).who !== "opponent" &&
        makesMana(registry, ability.effect),
    );
    known.set(def, found);
  }
  return found;
}

/** Whether something `me` controls makes mana as they attack. */
export function attackMakesMana(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  return state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object?.controller !== me) return false;
    const name = rulesTextName(object);
    return registry.has(name) && manaAsWeAttack(registry, registry.get(name));
  });
}
