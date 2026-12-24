// A permanent that is a card waiting to be taken: an artifact or enchantment
// whose whole text is "sacrifice this: draw a card" or "…: search your library
// for a land" (Mishra's Bauble, Expedition Map, Wayfarer's Bauble). On the
// battlefield it counted as a permanent, worth a card in hand or more, so
// casting it and cashing it in were each a tie with passing, and passing wins
// ties: the bots never did either (the card census, 2026-12-16).

import type { CardDefinition } from "../cards/define.js";
import { drawsForYou } from "../effect-worth.js";

/** What one is worth beside another permanent. Under the share
 * a delayed draw is counted at (`features.ts`' `DELAYED_DRAW`), so the
 * card is a gain. */
export const CASH_IN_SHARE = 0.65;

const memo = new WeakMap<CardDefinition, boolean>();

/** Whether `effect` draws us a card or finds us one, anywhere in its tree. */
function bringsACard(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(bringsACard);
  const node = effect as { readonly kind?: unknown; readonly who?: unknown; readonly target?: unknown; readonly destination?: unknown };
  if (node.kind === "draw") return drawsForYou(node.who) && node.target === undefined;
  if (node.kind === "search-library") return node.destination === "hand" || node.destination === "battlefield";
  return Object.values(effect).some(bringsACard);
}

/** Whether every word of `def` is a way to sacrifice it, one of them for a
 * card: no static or triggered ability, no mana, nothing it does and stays. */
export function cashesIn(def: CardDefinition): boolean {
  let known = memo.get(def);
  if (known === undefined) {
    const activated = def.activated ?? [];
    known =
      !def.types.includes("creature") &&
      !def.types.includes("land") &&
      !def.types.includes("planeswalker") &&
      !def.subtypes.includes("Equipment") &&
      !def.subtypes.includes("Aura") &&
      !def.subtypes.includes("Vehicle") &&
      (def.static ?? []).length === 0 &&
      // What it does as it enters is done (Soul-Guide Lantern).
      (def.triggered ?? []).every((t) => t.trigger.on === "enters-battlefield" && t.trigger.who === "self") &&
      activated.length > 0 &&
      activated.every((a) => a.cost.sacrifice === "self") &&
      activated.some((a) => bringsACard(a.effect));
    memo.set(def, known);
  }
  return known;
}

const rockMemo = new WeakMap<CardDefinition, boolean>();

/**
 * Whether `def` is a mana rock that can be cashed in for a card (Mind Stone,
 * Commander's Sphere, Hedron Archive): an artifact whose other abilities only
 * make mana. Once there are more lands than a turn spends (`ROCK_SPENT_AT`, `features.ts`)
 * the rock is the card it can still become.
 */
export function cashesInRock(def: CardDefinition): boolean {
  let known = rockMemo.get(def);
  if (known === undefined) {
    const activated = def.activated ?? [];
    known =
      def.types.includes("artifact") &&
      !def.types.includes("creature") &&
      !def.types.includes("land") &&
      (def.static ?? []).length === 0 &&
      (def.triggered ?? []).length === 0 &&
      activated.some((a) => a.effect?.kind === "add-mana") &&
      activated.some((a) => a.cost.sacrifice === "self" && bringsACard(a.effect)) &&
      activated.every((a) => a.effect?.kind === "add-mana" || a.cost.sacrifice === "self");
    rockMemo.set(def, known);
  }
  return known;
}
