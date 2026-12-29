/**
 * What the turn under way brings back before it ends: a permanent of ours
 * exiled until "the beginning of the next end step" (Norin the Wary, whenever
 * a creature attacks; Flickerwisp's target). The mirror of
 * `gone-at-end-step.ts`.
 *
 * An attack is scored as its combat ends, and Norin is in exile then: his own
 * attack, two Treasures from Guild Artisan for nothing, read as a creature
 * lost, and the seat stayed home in ten turns out of ten where a person sent
 * him (the kept games of 2026-12-22 to 28, `docs/bot-misplays.md`).
 */

import type { CardRegistry } from "../cards.js";
import { Game } from "../game.js";
import type { PlayerController } from "../controller.js";
import type { PlayerId } from "../primitives.js";
import type { DelayedTrigger, GameState } from "../state.js";
import { CombatRolloutController, rollout, untilDeadline, withoutLog } from "./simulate.js";

/** The most steps the rest of a turn is played for. */
const CEILING = 2_000;

/** Whether `delayed` puts a permanent back under `me`'s control at the end
 * step still to come this turn. */
function returnsOurs(state: GameState, delayed: DelayedTrigger, me: PlayerId): boolean {
  const effect = delayed.effect;
  if (effect.kind !== "return-flickered") return false;
  const at = delayed.at as { readonly step?: unknown; readonly whose?: unknown; readonly which?: unknown; readonly turnBegan?: unknown };
  if (at.step !== "end" || (at.which === "next-turn" && at.turnBegan !== true)) return false;
  if (at.whose !== undefined && at.whose !== "any" && at.whose !== state.turnOrder[state.turn.activePlayerIndex]) return false;
  return state.zones.shared.exile.some((id) => {
    const object = state.objects[id];
    if (object === undefined || object.flickerLink !== effect.link) return false;
    return effect.underYourControl === true ? delayed.controller === me : (effect.underPlayer ?? object.owner) === me;
  });
}

/** The turn's end twice: with what comes back, and with it staying away. */
export interface TurnEnds {
  readonly back: GameState;
  readonly gone: GameState;
}

/** `state` played on, everyone passing, to the end of its turn. */
function toTheTurnsEnd(state: GameState, registry: CardRegistry): GameState | null {
  return rollout(() => {
    const controllers: Record<PlayerId, PlayerController> = {};
    for (const player of state.turnOrder) controllers[player] = new CombatRolloutController(player, registry);
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers });
    const turn = state.turn.number;
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > CEILING || s.result.over || s.turn.number !== turn));
    return sim.state;
  });
}

/**
 * How the turn under way ends with what it brings back to `me`, beside how it
 * would with that staying in exile: the difference is what coming back is
 * worth, the enters triggers it sets off included, and nothing else the end
 * step does. `null` where nothing of ours is on its way back.
 */
export function endsWithReturns(state: GameState, registry: CardRegistry, me: PlayerId): TurnEnds | null {
  if (state.delayedTriggers.length === 0 || state.result.over) return null;
  if (state.turn.step === "end" || state.turn.step === "cleanup") return null;
  const ours = new Set(state.delayedTriggers.filter((delayed) => returnsOurs(state, delayed, me)));
  if (ours.size === 0) return null;
  const back = toTheTurnsEnd(state, registry);
  const gone = toTheTurnsEnd({ ...state, delayedTriggers: state.delayedTriggers.filter((delayed) => !ours.has(delayed)) }, registry);
  return back === null || gone === null ? null : { back, gone };
}
