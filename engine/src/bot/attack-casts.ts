/**
 * Spells kept for an attack that pays for them.
 *
 * Fire Lord Azula copies each spell cast while she is attacking, and the
 * attack makes two red mana for them. The bot cast its hand in the first main
 * phase, left her at home beside a Serra Angel or sent her once there was
 * nothing left to copy, and her average deck won 12% of its games
 * (`bot:commanders`, 2026-12-31). What each window asks is what a spell does
 * now, and now it does one thing.
 *
 * So the turn is played out the other way too (`EvalBotController.castInAttack`):
 * passed on to combat, she attacks whatever else does, and what can be cast
 * then is, by v1's rules ({@link CastingAttackController}). Where that comes
 * to more than the best thing to do first, the turn goes that way.
 */

import type { Action, LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { AttackerDeclaration, ControllerView } from "../controller.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameState } from "../state.js";
import { CombatRolloutController } from "./simulate.js";

/** The most spells cast in one attack. */
const CASTS_MOST = 8;

/** Whether `condition` asks that its own permanent is attacking. */
const whileAttacking = (condition: unknown): boolean => {
  const { kind, filter } = (condition ?? {}) as { readonly kind?: unknown; readonly filter?: { readonly attacking?: unknown } };
  return kind === "source" && filter?.attacking === true;
};

/** The permanents of `me`'s with an ability for each spell cast while they
 * attack ("whenever you cast a spell while Fire Lord Azula is attacking"). */
export function paidWhileAttacking(state: GameState, registry: CardRegistry, me: PlayerId): readonly ObjectId[] {
  return state.zones.shared.battlefield.filter((id) => {
    const object = state.objects[id];
    if (object?.controller !== me || object.tapped) return false;
    const name = rulesTextName(object);
    if (!registry.has(name)) return false;
    return registry.get(name).triggered.some((ability) => {
      const trigger = ability.trigger as { readonly on?: unknown; readonly who?: unknown };
      return trigger.on === "cast-spell" && trigger.who === "you" && (whileAttacking(ability.whileCondition) || whileAttacking(ability.condition));
    });
  });
}

/** Our seat in a turn passed on to its attack with the hand kept for it:
 * `payer` attacks `defender` beside whatever else would, and what v1 would
 * cast is cast while it does. */
export class CastingAttackController extends CombatRolloutController {
  private readonly payer: ObjectId;
  private readonly defender: PlayerId;
  private readonly usual: (view: ControllerView) => readonly AttackerDeclaration[];
  /** The attack made, and the spells cast in it. */
  attack: readonly AttackerDeclaration[] = [];
  readonly made: Action[] = [];

  constructor(player: PlayerId, registry: CardRegistry, payer: ObjectId, defender: PlayerId, usual: (view: ControllerView) => readonly AttackerDeclaration[]) {
    super(player, registry);
    this.payer = payer;
    this.defender = defender;
    this.usual = usual;
  }

  override declareAttackers(view: ControllerView): readonly AttackerDeclaration[] {
    const legal = view.legalActions().find((offer): offer is Extract<LegalAction, { kind: "declare-attackers" }> => offer.kind === "declare-attackers");
    const usual = this.usual(view);
    const able = legal?.eligible.includes(this.payer) === true && (legal.defendersFor[this.payer] ?? []).includes(this.defender);
    this.attack = able ? [...usual.filter((d) => d.attacker !== this.payer), { attacker: this.payer, defender: this.defender }] : usual;
    return this.attack;
  }

  override act(view: ControllerView): Action {
    const { state } = view;
    if (state.awaiting === null && state.turn.step === "declare-attackers" && state.zones.shared.stack.length === 0 && this.made.length < CASTS_MOST) {
      const cast = castWhileAttacking(view, this.payer, (offers) => this.propose(offers));
      if (cast !== null) {
        this.made.push(cast);
        return cast;
      }
    }
    return super.act(view);
  }
}

/** What `propose` casts of what `view` offers with `payer` attacking, or
 * `null` for nothing. */
function castWhileAttacking(view: ControllerView, payer: ObjectId, propose: (view: ControllerView) => Action): Action | null {
  if (view.state.objects[payer]?.attacking == null) return null;
  const offers = view.legalActions().filter((offer) => offer.kind === "cast-spell");
  if (offers.length === 0) return null;
  const action = propose({ ...view, legalActions: () => offers });
  return action.type === "cast-spell" ? action : null;
}
