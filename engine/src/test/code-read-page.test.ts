/**
 * What the 2026-12-23 read of the code found on the way from the engine to
 * the page: the question a player's own triggers are ordered by, and what a
 * room keeps the declare-blockers window for.
 */
import { describe, expect, it } from "vitest";

import { A, spawn, table, toHand } from "./harness.js";

describe("ordering your triggers only when it matters (rule 603.3b)", () => {
  /** Alice plays a Forest under `mine`, asked only when the order matters:
   * the names in each question put to her. */
  const landfall = (mine: readonly string[]): string[][] => {
    const { game, a } = table();
    for (const name of mine) spawn(game, name);
    game.setOrdersOwnTriggers(A, "when-it-matters");
    const asked: string[][] = [];
    a.orderTriggersFn = (_view, triggers) => {
      asked.push(triggers.map((t) => t.cardName));
      return triggers.map((_, i) => i);
    };
    game.dispatch({ type: "play-land", player: A, card: toHand(game, "Forest") });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null);
    return asked;
  };

  it("doesn't ask which of two copies of one ability goes first (two Evolution Sages)", () => {
    expect(landfall(["Evolution Sage", "Evolution Sage", "Courser of Kruphix"])).toEqual([]);
  });
});
