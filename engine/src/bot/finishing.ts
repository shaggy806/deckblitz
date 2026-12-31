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
 *
 * **And the cards in our hand that set such triggers off** (2026-12-28). With
 * Thor, God of Thunder out, a player on 5 is dead to two artifacts of three
 * and two mana, and no look-ahead saw it: each aims Thor at a creature, one
 * cast at a time. The bot found the kill in Blasphemous Act, and gave up five
 * creatures of its own for it (CHU9L-1 turn 32). What each card takes from the
 * player is played out, and the fewest losses and the least mana that add up
 * to their life are cast, after the attack ({@link FinishingController}).
 */

import type { Action, AttackerDeclaration, ChosenTargets, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import type { ControllerView, PlayerController } from "../controller.js";
import { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { pendingTargetDamage, pendingTargetPolarities } from "../target-polarity.js";
import type { TargetRef, TargetSpec } from "../target.js";
import { candidateActions } from "./candidates.js";
import { canBlock, combatCreatures } from "./combat-math.js";
import { manaPayableNow } from "./enough-x.js";
import { aimedPerFiring } from "./features.js";
import { CombatRolloutController, rollout, simulateAction, untilDeadline, withoutLog } from "./simulate.js";

export interface Finish {
  readonly victim: PlayerId;
  /** What our seat did first: the answer to the question waiting, where that
   * was left to it, or with none its first move. */
  readonly answer: Action | null;
  /** What it cast, in order. */
  readonly casts: readonly Action[];
  /** The board as the turn ends. */
  readonly after: GameState;
}

const NO_CARDS: ReadonlySet<ObjectId> = new Set();

const aimsByDef = new WeakMap<CardDefinition, boolean>();

/** The cards of `me`'s hand that may take part in finishing a player: all of
 * them with a permanent out whose trigger deals damage where we aim it (Thor,
 * God of Thunder; Terror of the Peaks), and none without. */
export function handToFinishWith(state: GameState, registry: CardRegistry, me: PlayerId): ReadonlySet<ObjectId> {
  const aims = state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    const name = object?.controller === me ? rulesTextName(object) : undefined;
    if (name === undefined || !registry.has(name)) return false;
    const def = registry.get(name);
    let known = aimsByDef.get(def);
    if (known === undefined) aimsByDef.set(def, (known = def.triggered.some((t) => aimedPerFiring(t.effect, t.targets) > 0)));
    return known;
  });
  return aims ? new Set(state.zones.perPlayer[me]?.hand ?? []) : NO_CARDS;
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

/** The most cards of our hand looked at for what they take from a player, the
 * sets of them being every one there is. */
const CASTS_WEIGHED = 9;

/** A card of ours cast alone: what it takes from the victim, and what it
 * costs us. */
interface Taking {
  readonly card: ObjectId;
  readonly taken: number;
  readonly mana: number;
  /** Creatures of ours it takes with it. */
  readonly lost: number;
}

/**
 * Our seat in that look-ahead: a combat rollout's, every trigger that can harm
 * the victim aimed at them, and v1's attack sent at them with whatever they
 * can't block besides. It casts only cards of `hand`, and only those that add
 * up to the kill ({@link toFinish}): one counted on through what v1 would cast
 * and draw came apart at the table in three of the kept games' 29 such turns.
 */
class FinishingController extends CombatRolloutController {
  /** Its first answer to a question, or with cards to cast its first move. */
  answered: Action | null = null;
  /** What it cast. */
  readonly made: Action[] = [];
  private readonly cards: CardRegistry;
  private readonly victim: PlayerId;
  private readonly hand: ReadonlySet<ObjectId>;
  /** Those still to cast, once chosen. */
  private left: ObjectId[] | null = null;

  constructor(playerId: PlayerId, cards: CardRegistry, victim: PlayerId, hand: ReadonlySet<ObjectId> = NO_CARDS) {
    super(playerId, cards);
    this.cards = cards;
    this.victim = victim;
    this.hand = hand;
  }

  override act(view: ControllerView): Action {
    const cast = this.nextCast(view);
    if (cast !== null) this.made.push(cast);
    const action = cast ?? super.act(view);
    if (view.state.awaiting !== null || this.hand.size > 0) this.answered ??= action;
    return action;
  }

  private alive(state: GameState): boolean {
    return state.players[this.victim]?.hasLost === false;
  }

  /** The next card to cast at the victim: in a main phase of ours with nothing
   * on the stack, and not before an attack that can still be made, which a
   * wipe would take the attackers of. */
  private nextCast(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    if (this.hand.size === 0 || state.awaiting !== null || state.zones.shared.stack.length > 0 || !this.alive(state)) return null;
    if (state.turnOrder[state.turn.activePlayerIndex] !== me || state.priority.holder !== me) return null;
    if (state.turn.step !== "postcombat-main" && !(state.turn.step === "precombat-main" && !this.mayAttack(state))) return null;
    const offers = view.legalActions().filter((o): o is CastOffer => o.kind === "cast-spell" && this.hand.has(o.card));
    this.left ??= this.toFinish(state, offers);
    while (this.left.length > 0) {
      const card = this.left.shift()!;
      const offer = offers.find((o) => o.card === card);
      const cast = offer === undefined ? null : this.atVictim(offer);
      if (cast !== null) return cast;
    }
    return null;
  }

  private mayAttack(state: GameState): boolean {
    return combatCreatures(state, this.cards, this.playerId, true, false, true).some(
      (c) => c.canAttack && c.damage > 0 && (state.objects[c.id]?.summoningSick !== true || c.keywords.has("haste")),
    );
  }

  /** `offer` as we would cast it, at the victim where it can name them. */
  private atVictim(offer: CastOffer): Action | null {
    const all = candidateActions(offer, this.playerId);
    const them = all.find((a) => a.type === "cast-spell" && (a.targets ?? []).some((t) => at(t, this.victim)));
    return them ?? all[0] ?? null;
  }

  /** The cards of `offers` that finish the victim, in the order to cast them:
   * of the sets whose mana we have and which add up to their life, the one
   * that costs us the fewest creatures and then the least mana. None where no
   * set does. */
  private toFinish(state: GameState, offers: readonly CastOffer[]): ObjectId[] {
    const me = this.playerId;
    const life = state.players[this.victim]?.life ?? 0;
    const open = manaPayableNow(state, this.cards, me);
    const ours = (s: GameState): number => combatCreatures(s, this.cards, me, false, false, true).length;
    const before = ours(state);
    const seen = new Set<ObjectId>();
    const takes: Taking[] = [];
    for (const offer of offers) {
      if (seen.has(offer.card) || seen.size >= CASTS_WEIGHED) continue;
      seen.add(offer.card);
      const cast = this.atVictim(offer);
      if (cast === null) continue;
      const after = simulateAction(state, this.cards, cast, "stack", "combat", new FinishingController(me, this.cards, this.victim));
      if (after === null || after.players[me]?.hasLost === true) continue;
      const taken = this.alive(after) ? life - (after.players[this.victim]?.life ?? 0) : life;
      if (taken <= 0) continue;
      takes.push({ card: offer.card, taken, mana: Math.max(0, open - manaPayableNow(after, this.cards, me)), lost: Math.max(0, before - ours(after)) });
    }
    const sum = (set: readonly Taking[], of: (t: Taking) => number): number => set.reduce((n, t) => n + of(t), 0);
    let best: { readonly set: readonly Taking[]; readonly lost: number; readonly mana: number } | null = null;
    for (let mask = 1; mask < 1 << takes.length; mask += 1) {
      const set = takes.filter((_, i) => (mask & (1 << i)) !== 0);
      const mana = sum(set, (t) => t.mana);
      if (mana > open || sum(set, (t) => t.taken) < life) continue;
      const lost = Math.max(...set.map((t) => t.lost));
      if (best === null || lost < best.lost || (lost === best.lost && mana < best.mana)) best = { set, lost, mana };
    }
    // What takes our own creatures last, the trigger's own maybe among them;
    // and what pays for itself first, a rock before what it helps to cast.
    return best === null ? [] : [...best.set].sort((a, b) => a.lost - b.lost || a.mana - b.mana).map((t) => t.card);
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
  /** Cards of our hand that may be cast to finish them ({@link handToFinishWith}). */
  readonly hand?: ReadonlySet<ObjectId>;
}

type CastOffer = Extract<LegalAction, { readonly kind: "cast-spell" }>;

/** The board as this turn ends with `seat` ours and nothing more cast, or
 * `null` where the engine wouldn't play it or the clock stopped it. */
export function turnPlayedOut(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  seat: PlayerController,
  { first, defends }: RestOfTurn = {},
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
  const seat = new FinishingController(me, registry, victim, rest.hand);
  const after = turnPlayedOut(state, registry, me, seat, rest);
  if (after === null || after.players[victim]?.hasLost !== true || after.players[me]?.hasLost === true) return null;
  return { victim, answer: seat.answered, casts: seat.made, after };
}
