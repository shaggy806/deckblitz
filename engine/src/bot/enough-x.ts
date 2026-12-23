/**
 * The X that is enough for a delve spell that counters "unless its controller
 * pays {X}" (Logic Knot).
 *
 * A bot casts an {X} spell at the largest X it can pay (`candidates.ts`), and
 * delve pays X too (rule 702.66a), so the largest X counts every card in the
 * graveyard. For most {X} spells more X does more (Empty the Pits), and a
 * graveyard spent on it is well spent. For this one, X past what the spell's
 * controller could pay does nothing: a bot with 43 cards in its graveyard and
 * five mana cast Logic Knot at X = 46 against a Swan Song, and exiled all 43
 * (a live game, 2026-11-24).
 *
 * So the X is capped at one more than that player could pay, counted
 * generously, and never below the largest X mana alone pays: mana held up on
 * another player's turn is spent on nothing else, and the margin covers mana
 * the count missed. Only a delve offer is capped so, where X can pass what
 * mana pays; Syncopate's X is as it was, and is spared v1's small-X floor
 * (`xIsAPayment`). An X that hits its caster (Earthquake) is capped below the
 * caster's life (2026-12-11).
 */

import type { LegalAction } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import { offerTexts } from "../cast-text.js";
import type { EffectSpec } from "../effects.js";
import { poolSize } from "../mana.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { manaOnBoard } from "./live-mana.js";

type CastSpellLegal = Extract<LegalAction, { kind: "cast-spell" }>;

/** The target slot whose controller pays {X} or has the spell countered:
 * the `unless` in `effect` an X is paid under, chosen by a target's
 * controller. */
function payerSlot(effect: EffectSpec | null | undefined): number | undefined {
  if (effect === null || effect === undefined) return undefined;
  if (effect.kind === "sequence") {
    for (const each of effect.effects) {
      const slot = payerSlot(each);
      if (slot !== undefined) return slot;
    }
    return undefined;
  }
  if (effect.kind !== "unless" || typeof effect.chooser !== "number") return undefined;
  return effect.options.some((o) => "payGeneric" in o && o.payGeneric === "x") ? effect.chooser : undefined;
}

/** Whether `effect`'s X is what a target's controller pays to stop it
 * ("counter target spell unless its controller pays {X}": Syncopate, Logic
 * Knot): its X need only pass what that player can pay, however small. */
export function xIsAPayment(effect: EffectSpec | null | undefined): boolean {
  return payerSlot(effect) !== undefined;
}

/** The mana `player` could pay with now, counted generously: what is in the
 * pool, and the most its untapped permanents come to (`manaOnBoard`). */
export function manaPayableNow(state: GameState, registry: CardRegistry, player: PlayerId): number {
  return manaOnBoard(state, registry, player, { floating: poolSize(state.players[player]?.manaPool ?? []), most: true });
}

/** The mana `me` has open for a ward (`ward-price.ts`): what floats and what
 * its untapped permanents make by themselves, less `spent` on what is being
 * aimed. Not the generous count: aimed at a ward we can't pay, it is countered. */
export function openForWard(state: GameState, registry: CardRegistry, me: PlayerId, spent = 0): number {
  return Math.max(0, manaOnBoard(state, registry, me, { floating: poolSize(state.players[me]?.manaPool ?? []) }) - spent);
}

/**
 * The largest X worth casting `legal` at, or `undefined` where its own
 * largest stands: every {X} spell but a delve one whose X a target's
 * controller pays to stop it. The most any offered target's controller could
 * pay, plus one; at least what mana alone pays.
 */
export function enoughX(state: GameState, registry: CardRegistry, legal: CastSpellLegal): number | undefined {
  const xCost = legal.xCost;
  if (xCost === undefined || legal.castModal !== undefined) return undefined;
  const effect = offerTexts(registry, legal)[0]?.effect;
  // X damage or life loss to each player, the caster among them
  // (Earthquake): no larger than leaves the caster alive. Offered only at
  // its largest, Earthquake on 5 life with seven Mountains killed its caster,
  // and four Grizzly Bears it would have killed at 2 killed her instead (a
  // probe, 2026-12-11).
  const caster = state.objects[legal.card]?.controller;
  const life = caster === undefined ? undefined : state.players[caster]?.life;
  const selfCap =
    life !== undefined && hurtsCasterByX(effect) && life - 1 < xCost.maxX ? Math.max(xCost.minX ?? 0, life - 1) : undefined;
  const delveCap = delveEnough(state, registry, legal, effect);
  const cap = selfCap === undefined ? delveCap : delveCap === undefined ? selfCap : Math.min(selfCap, delveCap);
  return cap !== undefined && cap < xCost.maxX ? cap : undefined;
}

/** Whether `effect` deals X damage to, or makes lose X life, each player or
 * its controller. */
function hurtsCasterByX(effect: EffectSpec | null | undefined): boolean {
  if (effect === null || effect === undefined) return false;
  if (effect.kind === "sequence") return effect.effects.some(hurtsCasterByX);
  if (effect.kind !== "damage" && effect.kind !== "lose-life") return false;
  const who = (effect as { readonly who?: unknown }).who;
  return effect.amount === "x" && (who === "each-player" || who === "you");
}

/** {@link enoughX} for a delve spell a target's controller pays {X} to stop. */
function delveEnough(
  state: GameState,
  registry: CardRegistry,
  legal: CastSpellLegal,
  effect: EffectSpec | null | undefined,
): number | undefined {
  const xCost = legal.xCost;
  const byX = legal.delve?.byX;
  if (xCost === undefined || byX === undefined || legal.delve?.fromHand !== undefined) return undefined;
  const slot = payerSlot(effect);
  const options = slot === undefined ? undefined : legal.targetOptions[slot];
  if (options === undefined || options.length === 0) return undefined;
  let payable = 0;
  for (const ref of options) {
    if (ref.kind !== "object") return undefined;
    const controller = state.objects[ref.object]?.controller;
    if (controller === undefined) return undefined;
    payable = Math.max(payable, manaPayableNow(state, registry, controller));
  }
  // The largest X no card need be exiled for.
  let byMana = xCost.minX ?? 0;
  for (let x = 0; x < byX.length && x <= xCost.maxX; x += 1) if (byX[x].minCards <= 0) byMana = Math.max(byMana, x);
  const enough = Math.max(payable + 1, byMana);
  return enough < xCost.maxX ? enough : undefined;
}

/** `legal` with its X capped at {@link enoughX}: what the bots' candidates
 * are built from. */
export function withEnoughX(state: GameState, registry: CardRegistry, legal: CastSpellLegal): CastSpellLegal {
  const enough = enoughX(state, registry, legal);
  return enough === undefined || legal.xCost === undefined ? legal : { ...legal, xCost: { ...legal.xCost, maxX: enough } };
}
