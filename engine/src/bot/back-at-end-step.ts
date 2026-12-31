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
 *
 * And what the rest of the turn pays for the attack itself
 * ({@link paysAfterCombat}).
 */

import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards.js";
import { Game } from "../game.js";
import type { PlayerController } from "../controller.js";
import type { PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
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

/** What an ability at the end of a turn asks or pays by, where it is the
 * attack that decides it: whether we attacked, whom our damage reached, which
 * of our creatures are tapped. */
const BY_THE_ATTACK = /attack|combat|dealt|tapped/i;

const paidByAttack = new WeakMap<CardDefinition, boolean>();

/**
 * Whether something of `me`'s pays for this turn's attack once the combat is
 * over: as the second main phase opens (Tymna the Weaver's cards, Neheb, the
 * Eternal's mana) or at the end step (Alesha, Who Laughs at Fate and the other
 * raids). An attack is scored as its combat ends, with none of it there: a
 * Righteous Valkyrie nobody could block stayed home beside Tymna, 2.9 points
 * against 3.1 (2026-12-31).
 */
export function paysAfterCombat(state: GameState, registry: CardRegistry, me: PlayerId): boolean {
  return state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object?.controller !== me) return false;
    const name = rulesTextName(object);
    if (!registry.has(name)) return false;
    const def = registry.get(name);
    let pays = paidByAttack.get(def);
    if (pays === undefined) {
      pays = def.triggered.some((ability) => {
        const { on, step } = ability.trigger as { readonly on?: unknown; readonly step?: unknown };
        if (on !== "step-begins") return false;
        return step === "postcombat-main" || (step === "end" && BY_THE_ATTACK.test(JSON.stringify([ability.condition, ability.whileCondition, ability.effect])));
      });
      paidByAttack.set(def, pays);
    }
    return pays;
  });
}

/** What the rest of the turn does to `value` for a board as a combat of `me`'s
 * ends, every seat passing: with nothing sent, whatever comes at the end of
 * any turn, and more where the attack is paid for ({@link paysAfterCombat}). */
export function gainsByTurnsEnd(state: GameState, registry: CardRegistry, value: (state: GameState) => number): number {
  if (state.result.over || state.turn.step === "end" || state.turn.step === "cleanup") return 0;
  const end = toTheTurnsEnd(state, registry);
  return end === null ? 0 : value(end) - value(state);
}
