/**
 * What the mana we have open can add to an attack of ours: the abilities on
 * our side of the table, and the instants in hand, that make creatures hit for
 * more until end of turn (Lathliss, Dragon Queen's "{1}{R}: Dragons you control
 * get +1/+0", Mirror Entity, Kessig Wolf Run).
 *
 * Both bots keep such a pump until blocks are declared, where it does the most
 * (`wastedNow`), and the arithmetic of a kill read our attackers as they stood:
 * five Dragons had 33 in the air past one blocker for a player on 34, with the
 * mana open for Lathliss's three times over, and she was kept home for want of
 * a kill (`bot:kills` over a game of `bot:own-scores`, 3067 turn 28,
 * 2026-12-30).
 *
 * {@link pumpsReach} says whether there is anything to ask, and
 * {@link PumpingController} is our seat in a combat played out with the mana
 * put into them.
 */

import type { ActivatedAbility } from "../abilities.js";
import type { Action, LegalAction } from "../actions.js";
import type { CardDefinition } from "../cards/define.js";
import type { CardRegistry } from "../cards.js";
import { offerTexts } from "../cast-text.js";
import type { ControllerView } from "../controller.js";
import type { EffectSpec } from "../effects.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { rulesTextName } from "../state.js";
import { amountSign } from "../target-polarity.js";
import { candidateActions } from "./candidates.js";
import { attackKills, combatCreatures, damageThrough } from "./combat-math.js";
import type { CombatCreature } from "./combat-math.js";
import { manaPayableNow } from "./enough-x.js";
import { printedAbilityOf, printedEffectOf } from "./printed-ability.js";
import { CombatRolloutController, MAX_BATCH, simulateAction, simulateSettled } from "./simulate.js";

/** Whether `effect` leaves a creature hitting for more until end of turn:
 * power added or doubled, a base power set, or double strike or trample; or
 * toughness, `byToughness` saying that is what they hit for. */
function grows(effect: EffectSpec | null | undefined, byToughness = false): boolean {
  switch (effect?.kind) {
    case "sequence":
      return effect.effects.some((part) => grows(part, byToughness));
    case "modify-pt":
    case "modify-pt-all":
      return effect.duration === "end-of-turn" && (amountSign(effect.power) > 0 || (byToughness && amountSign(effect.toughness) > 0));
    case "double-pt-all":
      return effect.duration === "end-of-turn";
    case "become":
      return effect.duration === "end-of-turn" && effect.filter !== undefined && effect.power !== undefined;
    case "grant-keyword":
    case "grant-keyword-all":
      return effect.duration === "end-of-turn" && (effect.keyword === "double-strike" || effect.keyword === "trample");
    default:
      return false;
  }
}

/** Assault Formation: our creatures hit for their toughness, by this card. */
const hitsByToughness = (def: CardDefinition): boolean => def.static.some((s) => s.combatDamageByToughness !== undefined);

/** Whether `ability` of `def` is one of them, at instant speed, that costs only
 * mana, a tap or a counter: what a sacrifice or a discard gives up is not the
 * attack's to spend. A modal one is where a mode is (Umezawa's Jitte). */
function isPump(def: CardDefinition, ability: ActivatedAbility): boolean {
  const { effect } = ability;
  const effects = effect?.kind === "modal" ? effect.modes.map((mode) => mode.effect) : [effect];
  if (ability.sorcerySpeed === true || !effects.some((each) => grows(each, hitsByToughness(def)))) return false;
  const { mana: _mana, tap: _tap, untap: _untap, removeCounter: _counter, ...rest } = ability.cost;
  return Object.values(rest).every((part) => part === undefined || part === null || part === false);
}

const pumpAbilities = new WeakMap<CardDefinition, readonly ActivatedAbility[]>();

function pumpsOf(def: CardDefinition): readonly ActivatedAbility[] {
  let found = pumpAbilities.get(def);
  if (found === undefined) pumpAbilities.set(def, (found = def.activated.filter((ability) => isPump(def, ability))));
  return found;
}

/** The most power one use of `effect` adds over `attackers` of ours, at `x`:
 * Infinity where the text gives no number. */
function mostAdded(effect: EffectSpec | null | undefined, attackers: number, x: number): number {
  switch (effect?.kind) {
    case "sequence":
      return effect.effects.reduce((sum, part) => sum + (grows(part, true) ? mostAdded(part, attackers, x) : 0), 0);
    case "modal":
      return Math.max(...effect.modes.map((mode) => (grows(mode.effect, true) ? mostAdded(mode.effect, attackers, x) : 0)));
    case "modify-pt":
    case "modify-pt-all":
    case "become": {
      const at = (amount: unknown): number => (typeof amount === "number" ? amount : amount === "x" ? x : amount === undefined ? 0 : Infinity);
      return Math.max(at(effect.power), at(effect.toughness)) * (effect.kind === "modify-pt" ? 1 : attackers);
    }
    default:
      return Infinity;
  }
}

/**
 * The most power what we could pay for now adds to an attack by `attackers` of
 * our creatures, counted generously (each pump with all the mana, and its
 * colours unread): 0 with none of them, and never less than the truth.
 */
export function pumpBound(state: GameState, registry: CardRegistry, me: PlayerId, attackers: number): number {
  if (attackers === 0) return 0;
  let mana: number | undefined;
  const open = (): number => (mana ??= manaPayableNow(state, registry, me));
  const worth = (effect: EffectSpec | null | undefined, cost: string | null, once: boolean): number => {
    const parsed = parseManaCost(cost);
    const fixed = manaValue(parsed);
    if (fixed > open()) return 0;
    if (/\{X\}/.test(cost ?? "")) return mostAdded(effect, attackers, open() - fixed);
    const times = once ? 1 : fixed === 0 ? MAX_BATCH : Math.min(MAX_BATCH, Math.floor(open() / fixed));
    return mostAdded(effect, attackers, 0) * times;
  };
  let total = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    for (const { effect, cost } of pumpsOf(registry.get(name))) {
      if (cost.tap && object.tapped) continue;
      total += worth(effect, cost.mana, cost.tap);
    }
  }
  for (const id of state.zones.perPlayer[me]?.hand ?? []) {
    const name = state.objects[id]?.cardName;
    if (name === undefined || !registry.has(name)) continue;
    const def = registry.get(name);
    if (def.types.includes("instant") && grows(def.effect)) total += worth(def.effect, def.manaCost, true);
  }
  return total;
}

/** Whether the open mana, put into them, could make `attackers` of ours the end
 * of one of `opponents`, whatever blocks: by damage, by commander damage or by
 * poison. Never no where it is so. */
export function pumpsReach(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  attackers: readonly CombatCreature[],
  opponents: readonly PlayerId[],
): boolean {
  const bound = pumpBound(state, registry, me, attackers.length);
  if (bound === 0) return false;
  const hits = (c: CombatCreature): number => (c.damage + (c.attackBonus ?? 0)) * (c.keywords.has("double-strike") ? 2 : 1);
  // Double strike given or power doubled is as much again.
  const power = 2 * attackers.reduce((sum, c) => sum + hits(c), 0) + 2 * bound;
  return opponents.some((p) => {
    const player = state.players[p];
    if (player === undefined || player.hasLost) return false;
    return (
      power >= player.life ||
      (attackers.some((c) => c.keywords.has("infect") || (c.toxic ?? 0) > 0) && (player.counters.poison ?? 0) + power >= 10) ||
      attackers.some((c) => c.isCommander && (player.commanderDamageTaken[c.id] ?? 0) + 2 * (hits(c) + bound) >= 21)
    );
  });
}

type PumpOffer = Extract<LegalAction, { kind: "activate-ability" | "cast-spell" }>;

function isPumpOffer(registry: CardRegistry, offer: LegalAction): offer is PumpOffer {
  if (offer.kind === "activate-ability") {
    const ability = printedAbilityOf(registry, offer);
    if (ability === undefined) return false;
    const def = registry.get(offer.cardName);
    return pumpsOf(def).includes(ability) && grows(printedEffectOf(registry, offer), hitsByToughness(def));
  }
  return offer.kind === "cast-spell" && offer.castModal === undefined && offerTexts(registry, offer).some(({ effect }) => grows(effect));
}

/** The most creatures of ours one pump is tried on, and pumps weighed. */
const AIMED_AT = 3;
const PUMPS_WEIGHED = 8;
/** A victim dead, beside any damage. */
const DEAD = 1000;

/**
 * Our seat in a combat played out, putting the open mana into its pumps in
 * `step`: as attackers are declared, for the board a kill's arithmetic is read
 * on (`boardAtBlocks`), and once blocks are, as we would (`simulateCombat`).
 * The pump that does the most against `victims` for its mana first, then again
 * while it can be paid. All of the mana: how few would do is asked at the
 * table, one at a time (`EvalBotController.pumpOn`).
 */
export class PumpingController extends CombatRolloutController {
  private readonly cards: CardRegistry;
  private readonly step: "declare-attackers" | "declare-blockers";
  /** Whom the attack is to kill: with none, it pumps nothing. */
  victims: readonly PlayerId[];
  private again: Action | null = null;
  /** The pumps made, in order. */
  readonly made: Action[] = [];

  constructor(playerId: PlayerId, cards: CardRegistry, step: "declare-attackers" | "declare-blockers", victims: readonly PlayerId[]) {
    super(playerId, cards);
    this.cards = cards;
    this.step = step;
    this.victims = victims;
  }

  override act(view: ControllerView): Action {
    const { state } = view;
    if (
      this.victims.length > 0 &&
      state.awaiting === null &&
      state.turn.step === this.step &&
      state.zones.shared.stack.length === 0 &&
      this.made.length < MAX_BATCH
    ) {
      const pump = this.pump(view);
      if (pump !== null) {
        this.made.push(pump);
        return pump;
      }
    }
    return super.act(view);
  }

  private pump(view: ControllerView): Action | null {
    const { state } = view;
    const me = this.playerId;
    const offers = view.legalActions().filter((offer): offer is PumpOffer => isPumpOffer(this.cards, offer));
    if (offers.length === 0) return null;
    const { again } = this;
    // Of several to kill, the next may be the one it is short for.
    if (again?.type === "activate-ability" && this.victims.length === 1) {
      const still = offers.some(
        (o) =>
          o.kind === "activate-ability" &&
          o.source === again.source &&
          o.abilityIndex === again.abilityIndex &&
          (again.targets ?? []).every((t, i) => t === null || (o.targetOptions[i] ?? []).some((r) => JSON.stringify(r) === JSON.stringify(t))),
      );
      if (still) return again;
    }
    const before = this.does(state);
    const mana = manaPayableNow(state, this.cards, me);
    let best: { readonly action: Action; readonly rate: number } | null = null;
    const tries = offers.flatMap((offer) => candidateActions(this.atAttackers(state, offer), me).slice(0, AIMED_AT));
    for (const action of tries.slice(0, PUMPS_WEIGHED)) {
      const made = simulateSettled(state, this.cards, me, action);
      if (made === null) continue;
      const spent = Math.max(0.5, mana - manaPayableNow(made.state, this.cards, me));
      const rate = (this.does(made.state) - before) / spent;
      if (rate > 0 && (best === null || rate > best.rate)) best = { action, rate };
    }
    this.again = best?.action ?? null;
    return this.again;
  }

  /** `offer` aimed at our own attackers alone, the ones nothing stops first. */
  private atAttackers(state: GameState, offer: PumpOffer): PumpOffer {
    if (offer.targetOptions.length === 0) return offer;
    const blocked = new Set<ObjectId | null | undefined>(state.zones.shared.battlefield.map((id) => state.objects[id]?.blocking));
    const sent = this.sentAt(state, this.victims);
    const rank = new Map(
      sent
        .sort((a, b) => Number(blocked.has(a.id)) - Number(blocked.has(b.id)) || b.damage - a.damage)
        .map((c, i) => [c.id, i] as const),
    );
    return {
      ...offer,
      targetOptions: offer.targetOptions.map((options) => {
        const ours = options.filter((t) => t.kind === "object" && rank.has(t.object));
        return ours.length === 0
          ? options
          : ours.sort((a, b) => (a.kind === "object" && b.kind === "object" ? rank.get(a.object)! - rank.get(b.object)! : 0));
      }),
    };
  }

  private sentAt(state: GameState, victims: readonly PlayerId[]): CombatCreature[] {
    return combatCreatures(state, this.cards, this.playerId, false, false, true)
      .filter((c) => victims.some((p) => state.objects[c.id]?.attacking === p))
      .map((c) => ({ ...c, attackBonus: 0 }));
  }

  /** What the attack on `state` does to the victims: {@link DEAD} for each it
   * kills, or the damage it gets through. However they block, before they do;
   * after, played out. */
  private does(state: GameState): number {
    if (this.step === "declare-blockers") {
      const after = simulateAction(state, this.cards, { type: "pass-priority", player: this.playerId }, "turn", "combat");
      if (after === null) return 0;
      return this.victims.reduce(
        (sum, p) => sum + (after.players[p].hasLost ? DEAD : Math.max(0, state.players[p].life - after.players[p].life)),
        0,
      );
    }
    return this.victims.reduce((sum, p) => {
      if (state.players[p].hasLost) return sum + DEAD;
      const sent = this.sentAt(state, [p]);
      const blockers = combatCreatures(state, this.cards, p, true, false, true);
      if (attackKills(state, this.cards, p, sent, blockers)) return sum + DEAD;
      // A little for power nothing lets through yet: the next may.
      return sum + damageThrough(sent, blockers).damage + 0.01 * sent.reduce((n, c) => n + c.damage, 0);
    }, 0);
  }
}
