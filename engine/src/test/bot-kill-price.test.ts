/**
 * What the evaluation gives for an opponent out of the game: `eliminations` by
 * the round, and two and a half of them for the one whose going leaves a
 * single opponent (`LEAVES_ONE`). An even seat's chance goes from a quarter to
 * a third by the first of three and from a third to a half by the second, and
 * measured the same (`docs/plans/bot-card-census.md`, "A kill, by who is
 * left").
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_WEIGHTS, eliminationShare, evaluateState } from "../bot/evaluate.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, D, table } from "./harness.js";

const NONE = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((key) => [key, 0])) as unknown as typeof DEFAULT_WEIGHTS;

/** What alice's score gains by each of `out` leaving in turn, on kills alone. */
function gains(players: 2 | 3 | 4, round: number, ...out: readonly PlayerId[]): number[] {
  const { game } = table({ players });
  game.state.turn.number = (round - 1) * players + 1;
  const score = (on: Game): number => evaluateState(on.state, on.registry, A, { ...NONE, eliminations: 10 });
  let before = score(game);
  return out.map((player) => {
    game.concede(player);
    const after = score(game);
    const gain = after - before;
    before = after;
    return gain;
  });
}

describe("the price of a kill", () => {
  it("is two and a half times as much when it leaves one opponent", () => {
    expect(gains(4, 10, B, C)).toEqual([10, 25]);
    expect(gains(4, 10, D, B)).toEqual([10, 25]);
    expect(gains(3, 10, B)).toEqual([25]);
  });

  it("grows with the round either way", () => {
    const [first, second] = gains(4, 2, B, C);
    expect(first).toBeCloseTo(10 * eliminationShare(2));
    expect(second).toBeCloseTo(25 * eliminationShare(2));
  });
});
