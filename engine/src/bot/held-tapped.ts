/**
 * A permanent that will stay tapped: stun counters, "it doesn't untap during
 * its controller's next untap step" (Frost Titan, Sleep, Junk Winder), an
 * exert, "enchanted creature doesn't untap" (Claustrophobia), a whole untap
 * step skipped (Yosei) or one that leaves some of it down (Exhaustion).
 *
 * A rollout ends as the next turn begins, before that untap step, and every
 * read of the turn after took being tapped as over by then. So an opponent's
 * Craw Wurm under three stun counters scored as one that had attacked, the
 * swing back counted it, and Sleep stayed in hand (2026-12-21).
 */

import { restrictionsOf } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import { matchesFilter } from "../filter.js";
import type { PlayerId } from "../primitives.js";
import { heldThroughUntapStepOf } from "../state.js";
import type { GameObject, GameState } from "../state.js";

/**
 * How many of its controller's next untap steps `object`, tapped now, stays
 * tapped through: 0 for one that is untapped or will untap as usual,
 * `Infinity` while something says it doesn't untap. Not its own "doesn't
 * untap during your untap step" (Basalt Monolith, Goblin Sharpshooter), which
 * comes with a way of its own to untap.
 */
export function untapsMissed(state: GameState, registry: CardRegistry, object: GameObject): number {
  if (!object.tapped) return 0;
  if (restrictionsOf(state, registry, object.id).has("doesnt-untap")) return Infinity;
  const skipped = object.skipsNextUntap === true ? 1 + (object.skipsFurtherUntaps ?? 0) : 0;
  const player = object.controller;
  const ofPlayer = object.skipsUntapOf?.find((hold) => hold.player === player)?.steps ?? 0;
  const held = Math.max(skipped, heldThroughUntapStepOf(object, player) ? Math.max(1, ofPlayer) : 0, object.exertedBy === player ? 1 : 0);
  const controller = state.players[player];
  const leftDown = controller?.untapSkips?.some((filter) => matchesFilter(state, registry, object.id, filter, { you: player })) === true;
  // A stun counter comes off in place of an untap, so only once those are
  // over, and what waits for the next untap step waits past a skipped one
  // (rule 614.10a).
  return (controller?.untapStepsToSkip ?? 0) + Math.max(held, leftDown ? 1 : 0) + (object.counters.stun ?? 0);
}

/** Whether `player`'s next combat phase will be skipped (Stonehorn Dignitary,
 * Blinding Angel, False Peace): nothing of theirs attacks on their next turn. */
export function skipsNextCombat(state: GameState, player: PlayerId): boolean {
  const at = state.players[player];
  return (at?.stepsToSkip?.combat ?? 0) > 0 || at?.noCombatNextTurn === true;
}

/** The share of the damage `object` threatens that being unable to attack on
 * its controller's next turn takes away, held tapped or their combat skipped. */
export function heldFromAttacking(state: GameState, registry: CardRegistry, object: GameObject): number {
  return Math.max(heldShare(state, registry, object), skipsNextCombat(state, object.controller) ? 1 / 3 : 0);
}

/** The share of what a permanent does that staying tapped takes away: a third
 * for one untap step, more for each after it, all of it for good. */
export function heldShare(state: GameState, registry: CardRegistry, object: GameObject): number {
  const missed = untapsMissed(state, registry, object);
  return missed === Infinity ? 1 : missed / (missed + 2);
}
