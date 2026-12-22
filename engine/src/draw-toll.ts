/**
 * The life a player loses for each card they draw, to permanents on the
 * battlefield: Sheoldred, the Apocalypse's 2, Nekusar, the Mindrazer's 1,
 * Spiteful Visions' 1 to everybody.
 *
 * For the bots' quick answers, which counted a card drawn as a card gained and
 * nothing else: in rollouts, and wherever the clock runs out, a seat took
 * Consecrated Sphinx's "you may draw two cards" under Sheoldred until it was
 * dead, so v2 never cast the Sphinx (games read by eye, 2026-12-22).
 */

import type { CardDefinition } from "./cards/define.js";
import type { CardRegistry } from "./cards/card-registry.js";
import type { PlayerId } from "./primitives.js";
import type { GameState } from "./state.js";
import { rulesTextName } from "./state.js";

/** What a permanent takes for a card drawn: by an opponent of its controller,
 * and by its controller too. */
interface Toll {
  readonly opponent: number;
  readonly own: number;
}
const FREE: Toll = { opponent: 0, own: 0 };

const DRAWER: ReadonlySet<unknown> = new Set(["trigger-controller", "trigger-player", "that-player"]);

/** Life `effect` has the player who drew lose, in a plain number: its own
 * steps', nothing under a "may", an "unless" or a condition. */
function takes(effect: unknown): number {
  if (effect === null || typeof effect !== "object") return 0;
  const node = effect as { readonly kind?: unknown; readonly effects?: unknown; readonly amount?: unknown; readonly who?: unknown; readonly target?: unknown };
  if (node.kind === "sequence" && Array.isArray(node.effects)) return node.effects.reduce((n: number, part) => n + takes(part), 0);
  if (node.kind !== "lose-life" && node.kind !== "damage") return 0;
  if (!DRAWER.has(node.who) && !DRAWER.has(node.target)) return 0;
  return typeof node.amount === "number" ? Math.max(0, node.amount) : 0;
}

const tolls = new WeakMap<CardDefinition, Toll>();

function tollOf(def: CardDefinition): Toll {
  const known = tolls.get(def);
  if (known !== undefined) return known;
  let opponent = 0;
  let own = 0;
  for (const ability of def.triggered) {
    const trigger = ability.trigger as { readonly on: string; readonly who?: unknown; readonly filter?: unknown; readonly nthEachTurn?: unknown };
    if (trigger.on !== "draws" || trigger.filter !== undefined || trigger.nthEachTurn !== undefined || ability.condition !== undefined) continue;
    const taken = takes(ability.effect);
    if (trigger.who === "opponent" || trigger.who === "any") opponent += taken;
    if (trigger.who === "any") own += taken;
  }
  const toll = opponent === 0 && own === 0 ? FREE : { opponent, own };
  tolls.set(def, toll);
  return toll;
}

/** Life `player` loses for each card they draw as the board stands. */
export function drawToll(state: GameState, registry: CardRegistry, player: PlayerId): number {
  let toll = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || state.players[object.controller]?.hasLost !== false) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    const each = tollOf(registry.get(name));
    toll += (object.controller === player ? each.own : each.opponent) * (object.stackCount ?? 1);
  }
  return toll;
}
