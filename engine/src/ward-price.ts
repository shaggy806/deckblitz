/**
 * What an opponent's ward (rule 702.21a) asks for a spell or ability aimed at
 * its permanent, for the bots to aim by: "counter it unless you pay".
 *
 * Nothing read it, so a trigger went at the most valuable permanent whatever
 * it took to get there. Hullbreaker Horror's "return target nonland permanent"
 * went at Sauron, the Dark Lord (ward: sacrifice a legendary artifact or
 * creature) in every look-ahead, came to nothing, and the free bounce was
 * turned down twice in a turn with Woodfall Primus and Mikaeus across the
 * table (a game read by eye, 2026-12-22).
 *
 * Printed wards only: one another permanent grants isn't on the card.
 */

import { isManaAbility } from "./abilities.js";
import type { LegalAction } from "./actions.js";
import type { CardRegistry } from "./cards.js";
import { computeCharacteristics } from "./characteristics.js";
import type { WardCost } from "./effects.js";
import { matchesFilter } from "./filter.js";
import { manaValue, parseManaCost } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { rulesTextName } from "./state.js";
import type { GameState } from "./state.js";

/** What a mana, a life and a card in hand paid are worth on `targetValue`'s
 * scale, where a mana value is a point and a vanilla 1/1 is three. */
const MANA = 1;
const LIFE = 0.5;
const CARD = 4;
/** A cost of a kind not read here (evidence, a blight, poison). */
const OTHER = 6;

/**
 * What aiming at the permanent `id` costs `me` past the spell or ability
 * itself: 0 with no ward, or one that is ours; `Infinity` where the ward can't
 * be paid, so what is aimed there is countered. `open` is the mana left to
 * pay with, `value` what giving up a permanent costs.
 */
export function wardPrice(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  id: ObjectId,
  open: () => number,
  value: (id: ObjectId) => number,
): number {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield" || object.controller === me) return 0;
  const name = rulesTextName(object);
  if (!registry.has(name)) return 0;
  let total = 0;
  for (const { effect } of registry.get(name).triggered) {
    if (effect?.kind === "ward") total += effect.cost === null ? Infinity : priceOf(effect.cost);
  }
  return total;

  function priceOf(cost: WardCost): number {
    const { or, ...first } = cost;
    return Math.min(onePrice(first), ...(or ?? []).map(onePrice));
  }

  function onePrice(cost: WardCost): number {
    let price = 0;
    if (cost.mana !== undefined) {
      const mana = manaValue(parseManaCost(cost.mana));
      if (mana > open()) return Infinity;
      price += MANA * mana;
    }
    if (cost.payGeneric !== undefined) price += OTHER;
    const life = (cost.payLife ?? 0) + (cost.payLifeAmount !== undefined ? Math.max(0, computeCharacteristics(state, registry, id).power) : 0);
    if (life > 0) {
      if (life >= (state.players[me]?.life ?? 0)) return Infinity;
      price += LIFE * life;
    }
    if (cost.discard !== undefined) {
      const of = cost.discardOf?.filter;
      const hand = state.zones.perPlayer[me]?.hand ?? [];
      const cards = of === undefined ? hand : hand.filter((card) => matchesFilter(state, registry, card, of, { you: me }));
      if (cards.length < cost.discard) return Infinity;
      price += CARD * cost.discard;
    }
    if (cost.sacrifice !== undefined) {
      const { filter, count = 1 } = cost.sacrifice;
      const given = state.zones.shared.battlefield
        .filter((own) => state.objects[own]?.controller === me && matchesFilter(state, registry, own, filter, { you: me }))
        .map(value)
        .sort((a, b) => a - b)
        .slice(0, count);
      if (given.length < count) return Infinity;
      price += given.reduce((sum, worth) => sum + worth, 0);
    }
    if (cost.collectEvidence !== undefined || cost.blight !== undefined || cost.poisonCounters !== undefined) price += OTHER;
    return price;
  }
}

/** The mana `me` has open for a ward: a mana for each untapped permanent with
 * a {T} mana ability, with what floats, less `spent` on what is being aimed. */
export function openForWard(state: GameState, registry: CardRegistry, me: PlayerId, spent = 0): number {
  let open = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me || object.tapped) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    if (registry.get(name).activated.some((ability) => ability.cost.tap === true && isManaAbility(ability))) open += object.stackCount ?? 1;
  }
  return Math.max(0, open - spent);
}

/** The mana a cast or activation takes before any ward is paid, as its card
 * prints it: enough to say whether a ward {2} can be met as well. */
export function offerMana(registry: CardRegistry, offer: Extract<LegalAction, { kind: "cast-spell" | "activate-ability" }>): number {
  if (!registry.has(offer.cardName)) return 0;
  const def = registry.get(offer.cardName);
  if (offer.kind === "cast-spell") return offer.free === true ? 0 : manaValue(parseManaCost(def.manaCost));
  return manaValue(parseManaCost(def.activated[offer.abilityIndex]?.cost.mana ?? null));
}
