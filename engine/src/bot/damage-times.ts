/**
 * What doubles damage on a board (Twinflame Tyrant, Dictate of the Twin Gods),
 * for the evaluation (`features.ts`) and for the arithmetic of what an attack
 * kills (`combat-math.ts`).
 */
import type { CardDefinition } from "../cards/define.js";
import { computedCacheMemo } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";

/** One "deals double that damage instead" a card's static makes: how many
 * times over, from whose sources and to whose side. */
interface DamageMultiplier {
  readonly times: number;
  readonly from: "any" | "controller";
  readonly to: "any" | "controller" | "opponents";
}

const multipliersByDef = new WeakMap<CardDefinition, readonly DamageMultiplier[]>();

/**
 * The damage multipliers `def` prints as plain statics: Dictate of the Twin
 * Gods and Furnace of Rath (every source, everyone), Fiery Emancipation and
 * Angrath's Marauders (sources you control), Gisela (to an opponent's side).
 * One with a condition, or a filter this doesn't read, is left out: unread,
 * it counts as it did before, for nothing.
 */
export function damageMultipliersOf(def: CardDefinition): readonly DamageMultiplier[] {
  const known = multipliersByDef.get(def);
  if (known !== undefined) return known;
  const out: DamageMultiplier[] = [];
  for (const s of def.static) {
    const r = s.replacement as
      | {
          readonly event?: unknown;
          readonly instead?: { readonly modify?: { readonly times?: unknown } };
          readonly source?: Readonly<Record<string, unknown>>;
          readonly to?: unknown;
        }
      | undefined;
    if (r === undefined || r.event !== "would-deal-damage" || s.condition !== undefined) continue;
    const times = r.instead?.modify?.times;
    if (typeof times !== "number" || times <= 1) continue;
    if (Object.keys(r).some((key) => key !== "event" && key !== "instead" && key !== "source" && key !== "to")) continue;
    const sourceKeys = Object.keys(r.source ?? {});
    if (sourceKeys.some((key) => key !== "controlledBy" && key !== "type")) continue;
    if (r.source !== undefined && (r.source.controlledBy !== "you" || (r.source.type ?? "creature") !== "creature")) continue;
    const to = r.to === undefined ? "any" : r.to === "opponent-side" ? "opponents" : r.to === "your-side" ? "controller" : null;
    if (to === null) continue;
    out.push({ times, from: r.source === undefined ? "any" : "controller", to });
  }
  multipliersByDef.set(def, out);
  return out;
}

/** Whether `def` doubles damage for everyone alike (Dictate of the Twin
 * Gods): worth what the two sides' damage makes it, not a creature of its
 * cost (`standingEffects`). */
export const multipliesEveryonesDamage = (def: CardDefinition): boolean =>
  damageMultipliersOf(def).some((m) => m.from === "any" && m.to === "any");

/**
 * How many times over the combat damage of `from`'s creatures to `to` is
 * dealt, by the multipliers on the battlefield ({@link damageMultipliersOf}).
 * 1 on nearly every board.
 *
 * The evaluation read damage at its printed size, so a doubler was a
 * permanent like any other, worth a creature of its cost: Kardur's bot cast
 * Dictate of the Twin Gods at 6 commander damage from a Slicer that then hit
 * for 12 and for 6, and with the weakest board of four, where one swing of
 * 15 became its 30 life (three kept live games, 2026-11-22).
 */
export function damageTimes(state: GameState, registry: CardRegistry): (from: PlayerId, to: PlayerId) => number {
  const live: { readonly controller: PlayerId; readonly m: DamageMultiplier }[] = [];
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || state.players[object.controller]?.hasLost !== false) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    for (const m of damageMultipliersOf(registry.get(name))) live.push({ controller: object.controller, m });
  }
  if (live.length === 0) return () => 1;
  return (from, to) => {
    let times = 1;
    for (const { controller, m } of live) {
      if (m.from === "controller" && from !== controller) continue;
      if (m.to === "controller" && to !== controller) continue;
      if (m.to === "opponents" && to === controller) continue;
      times *= m.times;
    }
    return times;
  };
}

/**
 * How many times over what `player`'s creatures deal to an opponent of theirs
 * is dealt, whichever opponent: {@link damageTimes} less what doubles damage
 * to one player's opponents alone, whoever deals it (another's Gisela, Blade
 * of Goldnight), which turns on whom they attack.
 */
export function damageTimesBy(state: GameState, registry: CardRegistry, player: PlayerId): number {
  return computedCacheMemo(`damage-times:${player}`, () => {
    let times = 1;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || state.players[object.controller]?.hasLost !== false) continue;
      const name = rulesTextName(object);
      if (!registry.has(name)) continue;
      for (const { times: over, from, to } of damageMultipliersOf(registry.get(name))) {
        if (object.controller === player ? to !== "controller" : from === "any" && to === "any") times *= over;
      }
    }
    return times;
  });
}
