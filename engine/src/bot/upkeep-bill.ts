/**
 * What a seat owes at its next upkeep, read off the cards: the Pacts' "at the
 * beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the
 * game." `next-upkeep.ts` plays that upkeep out; this half is only a reading,
 * for the features and for v1, which play nothing out.
 */

import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import type { EffectSpec } from "../effects.js";
import { manaSourceColors, pipsShort } from "../land-colors.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { PlayerId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
import { printedCardName } from "../state.js";

/** Whether `value` (an effect tree, walked as plain data) holds a
 * `lose-game` for the one whose effect it is. */
export function holdsOurLoss(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(holdsOurLoss);
  const record = value as Record<string, unknown>;
  if (record.kind === "lose-game" && (record.who === undefined || record.who === "you") && record.target === undefined) return true;
  return Object.values(record).some(holdsOurLoss);
}

/** The life `effect` is sure to cost the controller of `source`: a number, or
 * one for each counter on it (The One Ring). Nothing for what they may
 * decline, a coin decides (Mana Crypt) or a card not yet seen does (Dark
 * Confidant). */
function lifeCostOf(effect: EffectSpec | null | undefined, source: GameObject): number {
  if (effect === null || effect === undefined) return 0;
  if (effect.kind === "sequence") return effect.effects.reduce((sum, part) => sum + lifeCostOf(part, source), 0);
  // Modes that must be chosen, at their cheapest: Black Market Connections'
  // Treasure for 1 life. A turn was ended on 1 life with it out and life gain in
  // hand (a hunt game, a07 turn 30, 2026-12-24).
  if (effect.kind === "modal") {
    const least = typeof effect.minModes === "number" ? effect.minModes : 0;
    const costs = effect.modes.map((mode) => lifeCostOf(mode.effect, source)).sort((a, b) => a - b);
    return costs.slice(0, least).reduce((sum, cost) => sum + cost, 0);
  }
  if (effect.kind !== "lose-life" && effect.kind !== "damage") return 0;
  const { who, target } = effect as { readonly who?: unknown; readonly target?: unknown };
  if (target !== undefined || (who !== "you" && !(who === undefined && effect.kind === "lose-life"))) return 0;
  const amount: unknown = effect.amount;
  if (typeof amount === "number") return amount;
  const counted = amount as { readonly countersOn?: unknown; readonly counter?: unknown } | null;
  return counted?.countersOn === "source" && typeof counted.counter === "string" ? (source.counters[counted.counter] ?? 0) : 0;
}

/** The life `source`'s own abilities are sure to cost its controller at the
 * beginning of their upkeep: Phyrexian Arena's one, The One Ring's counters. */
export function lifeOwedAtUpkeep(def: CardDefinition, source: GameObject): number {
  let life = 0;
  for (const ability of def.triggered) {
    const trigger = ability.trigger as { readonly on?: unknown; readonly step?: unknown; readonly who?: unknown };
    if (trigger.on !== "step-begins" || (trigger.step !== "upkeep" && trigger.step !== "precombat-main") || (trigger.who !== "you" && trigger.who !== "any")) continue;
    life += lifeCostOf(ability.effect, source);
  }
  return life * (source.stackCount ?? 1);
}

/** What a permanent goes on taking from its controller each round and gives
 * nothing for: always, and only while they use no planeswalker. */
interface Toll {
  readonly always: number;
  readonly withoutLoyalty: number;
}

const NO_TOLL: Toll = { always: 0, withoutLoyalty: 0 };
const tollByDef = new WeakMap<CardDefinition, Toll>();

/** The life `effect` costs its controller where that is all it does and the
 * figure is printed; 0 for anything else. */
function onlyLife(effect: EffectSpec | null | undefined): number {
  if (effect === null || effect === undefined) return 0;
  if (effect.kind === "sequence") {
    const parts = effect.effects.map(onlyLife);
    return parts.length > 0 && parts.every((life) => life > 0) ? parts.reduce((sum, life) => sum + life, 0) : 0;
  }
  if (effect.kind !== "lose-life" && effect.kind !== "damage") return 0;
  const { who, target } = effect as { readonly who?: unknown; readonly target?: unknown };
  return who === "you" && target === undefined && typeof effect.amount === "number" ? effect.amount : 0;
}

function tollOf(def: CardDefinition): Toll {
  let known = tollByDef.get(def);
  if (known !== undefined) return known;
  known = NO_TOLL;
  for (const { trigger, condition, effect } of def.triggered) {
    if (trigger.on !== "step-begins" || trigger.who !== "you") continue;
    const life = onlyLife(effect);
    if (life === 0) continue;
    const unused = condition?.kind === "not" && condition.of.kind === "turn-history" && condition.of.what === "loyalty-activated";
    if (condition === undefined) known = { ...known, always: known.always + life };
    else if (unused) known = { ...known, withoutLoyalty: known.withoutLoyalty + life };
  }
  tollByDef.set(def, known);
  return known;
}

/**
 * The life `def`'s triggers take from its controller every round for nothing:
 * Jinxed Idol's two, and The Chain Veil's two while they have no planeswalker.
 * Not a price that comes with something (Phyrexian Arena's card), one that
 * isn't printed (The One Ring's is what its cards have cost so far), or one
 * with another "if" (Mana Vault's, only while it is tapped).
 */
export function lifeTollOf(state: GameState, registry: CardRegistry, def: CardDefinition, controller: PlayerId): number {
  const { always, withoutLoyalty } = tollOf(def);
  if (withoutLoyalty === 0) return always;
  const walks = state.zones.shared.battlefield.some((id) => {
    const object = state.objects[id];
    if (object?.controller !== controller) return false;
    const name = printedCardName(object);
    return registry.has(name) && registry.get(name).types.includes("planeswalker");
  });
  return walks ? always : always + withoutLoyalty;
}

type Delayed = GameState["delayedTriggers"][number];

/** A delayed ability of `me`'s that waits for a step of their own and can
 * lose them the game there. */
export const waitsForOurs = (delayed: Delayed, me: PlayerId, step: string): boolean =>
  delayed.controller === me && "step" in delayed.at && delayed.at.step === step && holdsOurLoss(delayed.effect);

/** The mana costs that see off an "unless" whose other end loses us the game. */
const paysOf = (effect: EffectSpec & { readonly kind: "unless" }): string[] =>
  effect.options.flatMap((option) => ("pay" in option && typeof option.pay === "string" ? [option.pay] : []));

/** The mana a bill in `effect` asks for. */
function billOf(effect: EffectSpec | null | undefined): number {
  if (effect === null || effect === undefined) return 0;
  if (effect.kind === "unless" && holdsOurLoss(effect.otherwise)) {
    const costs = paysOf(effect).map((cost) => manaValue(parseManaCost(cost)));
    return costs.length === 0 ? 0 : Math.min(...costs);
  }
  return effect.kind === "sequence" ? effect.effects.reduce((sum, part) => sum + billOf(part), 0) : 0;
}

/** The mana `player` will pay in their next upkeep to stay in the game. */
export function owedNextUpkeep(state: GameState, player: PlayerId): number {
  let mana = 0;
  for (const delayed of state.delayedTriggers) if (waitsForOurs(delayed, player, "upkeep")) mana += billOf(delayed.effect);
  return mana;
}

/** The bill a spell of `def` leaves for its caster's next upkeep, as a mana
 * cost; `null` for one that leaves none. */
function billLeftBy(effect: EffectSpec | null | undefined): string | null {
  if (effect === null || effect === undefined) return null;
  if (effect.kind === "sequence") {
    for (const part of effect.effects) {
      const bill = billLeftBy(part);
      if (bill !== null) return bill;
    }
    return null;
  }
  if (effect.kind !== "delayed-trigger" || effect.effect.kind !== "unless" || !holdsOurLoss(effect.effect.otherwise)) return null;
  return paysOf(effect.effect)[0] ?? null;
}

const billByDef = new WeakMap<CardDefinition, { readonly bill: string | null }>();

/**
 * Whether casting `def` leaves `me` a bill their permanents couldn't pay next
 * upkeep, beside what they owe already. Counted a mana a source, for v1,
 * which plays nothing out: a Sol Ring is worth one here.
 */
export function leavesUnpayableBill(state: GameState, registry: CardRegistry, me: PlayerId, def: CardDefinition): boolean {
  let known = billByDef.get(def);
  if (known === undefined) billByDef.set(def, (known = { bill: billLeftBy(def.effect) }));
  if (known.bill === null) return false;
  const sources = manaSourceColors(state, registry, me);
  return manaValue(parseManaCost(known.bill)) + owedNextUpkeep(state, me) > sources.length || pipsShort(known.bill, sources) > 0;
}
