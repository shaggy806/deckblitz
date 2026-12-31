/**
 * Whether a card gives its caster an extra turn they lose at the end of
 * (Final Fortune, Last Chance, Warrior's Oath, Chance for Glory, an uncleaved
 * Alchemist's Gambit), read off the card. `extra-turn-win.ts` plays that turn
 * out for v2; this half is only the reading, for v1, which plays nothing out.
 */

import type { CardDefinition } from "../cards/define.js";

const memo = new WeakMap<CardDefinition, boolean>();

/** Whether `value` (an effect tree, walked as plain data) holds a
 * `take-extra-turn` for its caster whose turn ends in the caster's loss. */
function holdsLosingExtraTurn(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(holdsLosingExtraTurn);
  const record = value as Record<string, unknown>;
  if (record.kind === "take-extra-turn") {
    const that = record.thatTurn as { atEndStep?: { effect?: { kind?: string; who?: unknown } } } | undefined;
    const loss = that?.atEndStep?.effect;
    return (
      record.target === undefined &&
      record.who === undefined &&
      loss?.kind === "lose-game" &&
      (loss.who === undefined || loss.who === "you")
    );
  }
  return Object.values(record).some(holdsLosingExtraTurn);
}

/** Whether casting `def` the usual way gives its caster an extra turn they
 * lose at the end of. */
export function losesAtExtraTurnEnd(def: CardDefinition): boolean {
  let known = memo.get(def);
  if (known === undefined) {
    known = holdsLosingExtraTurn(def.effect);
    memo.set(def, known);
  }
  return known;
}
