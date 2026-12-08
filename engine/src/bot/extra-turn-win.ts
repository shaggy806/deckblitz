/**
 * An extra turn that ends in our loss: cast only when that turn wins.
 *
 * Final Fortune, Last Chance, Warrior's Oath, Chance for Glory and Alchemist's
 * Gambit (uncleaved) give an extra turn "after this one" whose end step makes
 * their caster lose the game. `effect-worth.ts` prices any extra turn as
 * three cards, and the search plays a decision out to the end of the current
 * turn at most, so the loss lies past everything it looks at. On a board
 * where the bot read itself as dead to the swing back either way, casting
 * and passing tied and the tie went to the cast: alice cast Final Fortune at
 * 37 life against 35 and 35, attacked for 9 and lost at the extra turn's end
 * step, where passing kept the chance that Kenrith swung elsewhere (kept game
 * XJUJR-1, turn 24, 2026-11-28).
 *
 * **Whether the extra turn wins is played out, not read off it**, as
 * `dig-win.ts` plays a dig's card: the cast, the rest of this turn and the
 * extra turn, our seat playing as v1 does and the others blocking
 * (`simulate.ts`'s `"acting"`). The cast is offered only if that ends with
 * the game won. A flat penalty would hold a Final Fortune that does win
 * across two turns, which is what the card is for.
 *
 * Only v2 asks (`EvalBotController`), once a decision: the stand-ins inside
 * its rollouts play as v1 does, so a playout never starts inside another.
 */

import type { Action } from "../actions.js";
import type { CardRegistry } from "../cards.js";
import type { CardDefinition } from "../cards/define.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { PlayingRolloutController, simulateAction } from "./simulate.js";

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

/** A playout under way: one inside it never starts another. */
let searching = false;

/**
 * Whether `cast` (a `cast-spell` of a card {@link losesAtExtraTurnEnd} reads)
 * ends with `me` winning by the end of the extra turn it gives. `false` when
 * the playout fell over: the cast is then held, as one that loses.
 */
export function winsInExtraTurn(state: GameState, registry: CardRegistry, me: PlayerId, cast: Action): boolean {
  if (searching) return false;
  searching = true;
  try {
    const after = simulateAction(state, registry, cast, "next-turn", "acting", new PlayingRolloutController(me, registry));
    return after !== null && after.result.over && after.result.winner === me;
  } finally {
    searching = false;
  }
}
