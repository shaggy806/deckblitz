/**
 * Whether a player can be dead by the end of our turn if the rest of it is
 * spent on them: every trigger we can aim at them, and the attack
 * (`EvalBotController.finishers`).
 *
 * A bot aims its triggers one at a time, each at what its own damage does
 * most to, and a trigger's damage at a player nearly always does less than at
 * a creature it kills. The Ur-Dragon entering beside Terror of the Peaks and
 * Roaming Throne was twenty damage at two creatures, with the attack still to
 * come and Utvara Hellkite in hand for twelve more: six triggers, 38 damage,
 * and a player on 29 with nothing to block a flier, who won the game the next
 * turn (the user's game 2MH9R-1 turn 23, 2026-12-22).
 *
 * A kill once begun is asked again at each question on the way to it, on the
 * board as it then stands, and carried on while it still comes out
 * (`EvalBotController.finishOn`): a bot that began one and then chose its
 * attack afresh sent nobody (AZYJ4-1 turn 29).
 */

import type { Action, AttackerDeclaration, ChosenTargets } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { ControllerView, PlayerController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { pendingTargetDamage, pendingTargetPolarities } from "../target-polarity.js";
import type { TargetRef, TargetSpec } from "../target.js";
import { canBlock, combatCreatures } from "./combat-math.js";
import { CombatRolloutController, rollout, untilDeadline, withoutLog } from "./simulate.js";

export interface Finish {
  readonly victim: PlayerId;
  /** What our seat did first: the answer to the question waiting, where that
   * was left to it. */
  readonly answer: Action | null;
  /** The board as the turn ends. */
  readonly after: GameState;
}

const at = (ref: TargetRef | null | undefined, player: PlayerId): boolean => ref?.kind === "player" && ref.player === player;

/**
 * `targets`, the answer our waiting trigger would have, with `victim` in the
 * slot that deals the most of those they could be in, or `null` where its
 * damage can't reach them. One slot: the others of a trigger that has several
 * are "other targets" (Drakuseth, Maw of Flames).
 */
export function aimedAtPlayer(
  state: GameState,
  registry: CardRegistry,
  targets: ChosenTargets,
  options: readonly (readonly TargetRef[])[],
  victim: PlayerId,
): ChosenTargets | null {
  const polarities = pendingTargetPolarities(state, registry);
  const damages = pendingTargetDamage(state, registry);
  let slot = -1;
  for (let i = 0; i < Math.min(targets.length, options.length); i += 1) {
    if (polarities?.[i] !== "harm" || !((damages[i] ?? 0) > 0) || !options[i]!.some((ref) => at(ref, victim))) continue;
    if (slot < 0 || damages[i]! > damages[slot]!) slot = i;
  }
  if (slot < 0) return null;
  const them = options[slot]!.find((ref) => at(ref, victim))!;
  // Aimed at them already from another slot: the two trade places.
  return targets.map((target, i) => (i === slot ? them : at(target, victim) ? targets[slot]! : target));
}

/**
 * Our seat in that look-ahead: a combat rollout's, every trigger that can harm
 * the victim aimed at them, and v1's attack sent at them with whatever they
 * can't block besides. It casts nothing more: a kill counted on through what
 * v1 would cast and draw came apart at the table in three of the kept games'
 * 29 such turns.
 */
class FinishingController extends CombatRolloutController {
  /** Its first answer to a question. */
  answered: Action | null = null;
  private readonly cards: CardRegistry;
  private readonly victim: PlayerId;

  constructor(playerId: PlayerId, cards: CardRegistry, victim: PlayerId) {
    super(playerId, cards);
    this.cards = cards;
    this.victim = victim;
  }

  override act(view: ControllerView): Action {
    const action = super.act(view);
    if (view.state.awaiting !== null) this.answered ??= action;
    return action;
  }

  private alive(state: GameState): boolean {
    return state.players[this.victim]?.hasLost === false;
  }

  override chooseTargets(
    view: ControllerView,
    sourceName: string,
    specs: readonly TargetSpec[],
    legalOptions: readonly (readonly TargetRef[])[],
  ): ChosenTargets {
    const usual = super.chooseTargets(view, sourceName, specs, legalOptions);
    if (!this.alive(view.state)) return usual;
    return aimedAtPlayer(view.state, this.cards, usual, legalOptions, this.victim) ?? usual;
  }

  override declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const usual = super.declareAttackers(view);
    const offer = view.legalActions().find((o) => o.kind === "declare-attackers");
    if (offer?.kind !== "declare-attackers" || !this.alive(view.state)) return usual;
    const canReach = (id: ObjectId): boolean => (offer.defendersFor[id] ?? []).includes(this.victim);
    const sent = usual.map((d) => (canReach(d.attacker) ? { ...d, defender: this.victim } : d));
    const already = new Set(usual.map((d) => d.attacker));
    const blockers = combatCreatures(view.state, this.cards, this.victim, true, false, true).filter((c) => c.canBlock);
    // A token stack is listed once a token, and sent whole.
    const open = new Set(
      combatCreatures(view.state, this.cards, this.playerId, false, false, true)
        .filter((c) => c.damage > 0 && !already.has(c.id) && offer.eligible.includes(c.id) && canReach(c.id))
        .filter((c) => !blockers.some((b) => canBlock(b, c)))
        .map((c) => c.id),
    );
    return [...sent, ...[...open].map((attacker) => ({ attacker, defender: this.victim }))];
  }
}

/** A hard ceiling on the rest of one turn, as every rollout has. */
const MAX_STEPS = 400;

/** How the rest of our turn is played out: `first`, an answer to begin with
 * (left out, our seat answers the question waiting), and `defends`, the seat
 * each opponent blocks from (left out, v1's blocks, which chump only to stay
 * alive). */
export interface RestOfTurn {
  readonly first?: Action;
  readonly defends?: (player: PlayerId) => PlayerController;
}

/** The board as this turn ends with `seat` ours and nothing more cast, or
 * `null` where the engine wouldn't play it or the clock stopped it. */
function turnPlayedOut(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  seat: PlayerController,
  { first, defends }: RestOfTurn,
): GameState | null {
  const controllers: Record<PlayerId, PlayerController> = {};
  for (const player of state.turnOrder) controllers[player] = defends?.(player) ?? new CombatRolloutController(player, registry);
  controllers[me] = seat;
  const turn = state.turn.number;
  return rollout(() => {
    const sim = Game.fromSnapshot(withoutLog(state), { registry, controllers });
    if (first !== undefined) sim.dispatch(first);
    let steps = 0;
    sim.advanceUntil(untilDeadline((s) => (steps += 1) > MAX_STEPS || s.turn.number !== turn));
    return sim.state;
  });
}

/** The board as this turn ends after `first`, our triggers aimed as v1 aims
 * them: what a kill is compared with. */
export function usualEnd(state: GameState, registry: CardRegistry, me: PlayerId, rest: RestOfTurn): GameState | null {
  return turnPlayedOut(state, registry, me, new CombatRolloutController(me, registry), rest);
}

/**
 * The rest of our turn spent on `victim`: the board it ends on, or `null`
 * where they live, or we don't.
 */
export function finish(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  victim: PlayerId,
  rest: RestOfTurn = {},
): Finish | null {
  const seat = new FinishingController(me, registry, victim);
  const after = turnPlayedOut(state, registry, me, seat, rest);
  if (after === null || after.players[victim]?.hasLost !== true || after.players[me]?.hasLost === true) return null;
  return { victim, answer: seat.answered, after };
}
