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
import type { GameState } from "../state.js";

/** Whether `value` (an effect tree, walked as plain data) holds a
 * `lose-game` for the one whose effect it is. */
export function holdsOurLoss(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(holdsOurLoss);
  const record = value as Record<string, unknown>;
  if (record.kind === "lose-game" && (record.who === undefined || record.who === "you") && record.target === undefined) return true;
  return Object.values(record).some(holdsOurLoss);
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
