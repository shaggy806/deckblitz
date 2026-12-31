/**
 * A combat more on each of a player's turns: Aurelia, the Warleader; Karlach,
 * Fury of Avernus; Genji Glove; Aggravated Assault. Which of the player's
 * creatures attack again by it, and how much of the time.
 *
 * A rollout ends with the turn, so the evaluation only ever saw the combat of
 * this turn: Aurelia was worth what Air Elemental is, and her bot cast
 * Aurelia, the Law Above beside a team in her place (a kept game, ZN2K6-5
 * turn 16, 2026-12-28). Over 40 kept boards played on from her and from the
 * same 3/4 without her trigger, the trigger was worth 5.4 ± 1.4 points of win
 * chance two turns on: 1.2 ± 0.3 of the evaluation for each point of power
 * that attacks again (`playerFeatures` counts one, as for any life taken a
 * round).
 */

import { costLosesSource } from "../abilities.js";
import type { ActivatedAbility, TriggeredAbility } from "../abilities.js";
import { combatDamageOf, computeCharacteristics, computedCacheMemo, hasLostAbilities, staticConditionMet } from "../characteristics.js";
import type { Characteristics } from "../characteristics.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition, StaticCondition } from "../cards/define.js";
import { matchesFilter } from "../filter.js";
import type { CardFilter } from "../filter.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { rulesTextName } from "../state.js";
import type { GameObject, GameState } from "../state.js";
import { manaOnBoard } from "./live-mana.js";

/** What an extra combat untaps: all that match, or one creature. */
type Untaps =
  | { readonly filter: CardFilter; readonly others: boolean }
  /** Its own permanent, the creature it is attached to, or the best of ours. */
  | "source"
  | "host"
  | "best";

interface ExtraCombat {
  readonly untaps: readonly Untaps[];
  /** The creature that has to attack for it: its own permanent, or the one it
   * is attached to. `null` where any will do. */
  readonly needs: "source" | "host" | null;
  /** Where any will do, what it has to be (Tifa's power 7, a Samurai), and
   * the power that has to attack together (Desert Were-Worm). */
  readonly by: CardFilter | null;
  readonly power: number;
  /** On how many of its controller's turns it comes. */
  readonly share: number;
  /** Mana it costs each time. */
  readonly mana: number;
  /** An "if" about the board (delirium). */
  readonly when: StaticCondition | null;
}

/**
 * How often a trigger that adds a combat fires on its controller's turns. One
 * on attacking is there for the asking; one on combat damage has to get
 * through; one on attacking alone keeps the rest of the team at home; an
 * exerted creature misses the next untap. Any other waits on something nobody
 * sets out to do (a block, a death).
 */
const SHARE: Readonly<Record<string, number>> = {
  attacks: 1,
  "attack-with": 1,
  "deals-combat-damage-to-player": 0.6,
  "deals-damage-batch": 0.6,
  "attacks-alone": 0.5,
  exerted: 0.5,
  // Landfall (Moraug, Fury of Akoum).
  "enters-battlefield": 0.6,
};
const SELDOM = 0.2;
/** Eight energy at two an attack (Lightning Runner). */
const ENERGY_SHARE = 0.25;

/** About the moment, not the board: "if it's the first combat phase". */
const OF_THE_MOMENT: ReadonlySet<string> = new Set(["turn-structure", "your-turn"]);

/** The triggers whose filter is of the creatures that attack. */
const OF_ATTACKERS: ReadonlySet<string> = new Set(["attacks", "attack-with", "attacks-alone", "deals-damage-batch", "deals-combat-damage-to-player"]);

type Node = Readonly<Record<string, unknown>>;

/** What of `effect` untaps, and what has to be paid on the way to its extra
 * combat; `null` when it adds none. */
function combatIn(effect: unknown): { readonly untaps: readonly unknown[]; readonly mana: number; readonly energy: boolean } | null {
  let found: { mana: number; energy: boolean } | null = null;
  const untaps: unknown[] = [];
  const walk = (value: unknown, mana: number, energy: boolean): void => {
    if (value === null || typeof value !== "object") return;
    const node = value as Node;
    if (node.kind === "untap" || node.kind === "untap-all") untaps.push(node);
    if (node.kind === "additional-combat") found = { mana, energy };
    const paid = node.kind === "may" && typeof node.cost === "string" ? manaValue(parseManaCost(node.cost)) : 0;
    const charged = energy || (node.kind === "may" && node.costEnergy !== undefined);
    for (const inner of Object.values(node)) walk(inner, mana + paid, charged);
  };
  walk(effect, 0, false);
  const at = found as { mana: number; energy: boolean } | null;
  return at === null ? null : { untaps, ...at };
}

/** `node`, an instruction that untaps, as what it leaves ready to attack
 * again. Those "attacking" or that "attacked this turn" are whoever attacked. */
function untapsOf(node: unknown, attached: boolean): Untaps {
  const { kind, target, filter, exceptSource } = node as Node;
  if (kind === "untap-all") {
    const { attacking: _now, attackedThisTurn: _earlier, ...rest } = (filter ?? {}) as Node;
    return { filter: rest as CardFilter, others: exceptSource === true };
  }
  if (target === "source") return "source";
  return attached && target === "trigger-object" ? "host" : "best";
}

/** A trigger's own `if` as what it asks of the board. `undefined` for one
 * that can't be asked between turns. */
function boardCondition(condition: TriggeredAbility["condition"]): StaticCondition | null | undefined {
  if (condition === undefined) return null;
  const parts = condition.kind === "all" ? condition.of : [condition];
  const lasting = parts.filter((part) => !OF_THE_MOMENT.has(part.kind));
  if (lasting.length === 0) return null;
  return lasting.length === 1 ? (lasting[0] as StaticCondition) : undefined;
}

/** Fires once in its permanent's life (All-Out Assault): this turn's combat,
 * which the rollout plays. */
const once = (t: TriggeredAbility): boolean =>
  t.trigger.on === "enters-battlefield" && (t.trigger as { readonly who?: unknown }).who === "self";

function fromTrigger(t: TriggeredAbility): ExtraCombat | null {
  const made = once(t) ? null : combatIn(t.effect);
  if (made === null) return null;
  const when = boardCondition(t.condition);
  if (when === undefined) return null;
  const { who, filter, totalPower } = t.trigger as {
    readonly who?: unknown;
    readonly filter?: CardFilter;
    readonly totalPower?: { readonly atLeast?: unknown };
  };
  const needs = who === "self" ? "source" : who === "attached" ? "host" : null;
  return {
    untaps: made.untaps.map((node) => untapsOf(node, who === "attached")),
    needs,
    by: needs === null && OF_ATTACKERS.has(t.trigger.on) ? (filter ?? null) : null,
    power: typeof totalPower?.atLeast === "number" ? totalPower.atLeast : 0,
    share: (SHARE[t.trigger.on] ?? SELDOM) * (made.energy ? ENERGY_SHARE : 1),
    mana: made.mana,
    when,
  };
}

function fromAbility(a: ActivatedAbility): ExtraCombat | null {
  // A planeswalker's last ability isn't one for every turn (Zariel).
  if (a.loyaltyCost !== undefined || a.cost?.tap === true || costLosesSource(a.cost)) return null;
  const made = combatIn(a.effect);
  if (made === null) return null;
  const mana = manaValue(parseManaCost(a.cost?.mana ?? "")) + made.mana;
  return { untaps: made.untaps.map((node) => untapsOf(node, false)), needs: null, by: null, power: 0, share: 1, mana, when: null };
}

const byDefinition = new WeakMap<CardDefinition, readonly ExtraCombat[]>();

/** The extra combats a permanent with `def`'s text can bring its controller
 * turn after turn. None for nearly every card. */
export function extraCombatsOf(def: CardDefinition): readonly ExtraCombat[] {
  let known = byDefinition.get(def);
  if (known === undefined) {
    known = [...def.triggered.map(fromTrigger), ...def.activated.map(fromAbility)].filter((c) => c !== null);
    byDefinition.set(def, known);
  }
  return known;
}

/** Whether a creature attacks at all: not a defender, nor one that can't. */
const attacks = (c: Characteristics): boolean =>
  c.types.includes("creature") && !c.restrictions.has("cant-attack") && (!c.keywords.has("defender") || c.canAttackAsThoughNoDefender);

/** The share of its controller's turns an ability costing `mana` is paid for:
 * none short of it, and half with no more than it, since that is the turn. */
const paidShare = (mana: number, available: number): number =>
  mana === 0 ? 1 : available < mana ? 0 : Math.min(1, available / (2 * mana));

/** How many times more each creature of its controller's attacks in a turn of
 * theirs by what the permanent `object` says; `free` leaves out the combats
 * that take mana. */
function againBy(state: GameState, registry: CardRegistry, object: GameObject, free = false): ReadonlyMap<ObjectId, number> {
  const again = new Map<ObjectId, number>();
  const name = rulesTextName(object);
  const combats = registry.has(name) ? extraCombatsOf(registry.get(name)).filter(({ mana }) => !free || mana === 0) : [];
  if (combats.length === 0 || hasLostAbilities(state, registry, object)) return again;
  const you = object.controller;
  const team: { readonly id: ObjectId; readonly c: Characteristics }[] = [];
  for (const id of state.zones.shared.battlefield) {
    if (state.objects[id]?.controller !== you) continue;
    const c = computeCharacteristics(state, registry, id);
    if (attacks(c)) team.push({ id, c });
  }
  const host = object.attachedTo ?? null;
  const together = team.reduce((sum, { id, c }) => sum + Math.max(0, combatDamageOf(c)) * (state.objects[id]?.stackCount ?? 1), 0);
  for (const { untaps, needs, by, power, share, mana, when } of combats) {
    const needed = needs === "source" ? object.id : needs === "host" ? host : null;
    const bringing = team.filter(({ id }) =>
      needs !== null ? id === needed : by === null || matchesFilter(state, registry, id, by, { you, source: object.id }),
    );
    if (bringing.length === 0 || together < power) continue;
    const best = (needs === null ? bringing : team).reduce((a, b) => (combatDamageOf(b.c) > combatDamageOf(a.c) ? b : a));
    if (when !== null && !staticConditionMet(state, registry, object, when, { includeSelf: true })) continue;
    const often = share * paidShare(mana, mana === 0 ? 0 : manaOnBoard(state, registry, you, { nextTurn: true, most: true }));
    if (often === 0) continue;
    for (const { id, c } of team) {
      // One with vigilance is still untapped, whatever the text untaps.
      const ready =
        c.keywords.has("vigilance") ||
        untaps.some((u) =>
          u === "source"
            ? id === object.id
            : u === "host"
              ? id === host
              : u === "best"
                ? id === best.id
                : !(u.others && id === object.id) && matchesFilter(state, registry, id, u.filter, { you, source: object.id }),
        );
      if (ready) again.set(id, (again.get(id) ?? 0) + often);
    }
  }
  return again;
}

/** How many times more each of `player`'s creatures attacks in a turn of
 * theirs, by every permanent they have that says so; `null` for the usual
 * board, where none does. `free` leaves out the combats that take mana
 * (Najeela, the Blade-Blossom): what may be paid for isn't what is coming. */
export function attacksAgain(state: GameState, registry: CardRegistry, player: PlayerId, free = false): ReadonlyMap<ObjectId, number> | null {
  return computedCacheMemo(`attacks-again:${player}:${free}`, () => {
    let all: Map<ObjectId, number> | null = null;
    for (const id of state.zones.shared.battlefield) {
      const object = state.objects[id];
      if (object === undefined || object.controller !== player) continue;
      const name = rulesTextName(object);
      if (!registry.has(name) || extraCombatsOf(registry.get(name)).length === 0) continue;
      all ??= new Map();
      for (const [creature, times] of againBy(state, registry, object, free)) all.set(creature, (all.get(creature) ?? 0) + times);
    }
    return all;
  });
}

/** The combat damage a turn that the permanent `id` has its controller's
 * creatures deal again. */
export function damageAgainBy(state: GameState, registry: CardRegistry, id: ObjectId): number {
  const object = state.objects[id];
  if (object === undefined) return 0;
  let damage = 0;
  for (const [creature, times] of againBy(state, registry, object)) {
    damage += Math.max(0, combatDamageOf(computeCharacteristics(state, registry, creature))) * times * (state.objects[creature]?.stackCount ?? 1);
  }
  return damage;
}
