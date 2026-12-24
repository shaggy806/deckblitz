/**
 * Whether a card says anything about life being paid or lost, or about how much
 * of it a player has: a trigger on it (Vilis, Broker of Blood; Font of
 * Agonies), a condition or a count (Rowan, Scion of War; Death's Shadow), a
 * replacement of the payment (Ashiok, Wicked Manipulator). One that only gains,
 * pays or takes life doesn't.
 *
 * Read off the words its definition uses, so a new word that reads life belongs
 * in {@link READS}. It decides nothing a rule does: only whether a question that
 * nobody would say yes to is left out (`Game.lifePaidIsNoticed`).
 */
import type { CardDefinition } from "./cards/define.js";

const READS =
  /lifeTotal|life-total|life-lost|lost-life|loses-life|pays-life|would-lose-life|would-pay-life|life-as-turn-began|life-stat|lifeDifference|defenderLife|mostLife|leastLife|LifeFloor|"life"/;

const known = new WeakMap<CardDefinition, boolean>();

export function readsLife(def: CardDefinition): boolean {
  let reads = known.get(def);
  if (reads === undefined) {
    reads = READS.test(JSON.stringify(def));
    known.set(def, reads);
  }
  return reads;
}
