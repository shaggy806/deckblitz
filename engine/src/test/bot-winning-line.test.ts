/**
 * A plan that wins the game this turn isn't turned down for what it leaves us
 * open to: nobody is left to swing back (`EvalBotController.lineSafe`). From a
 * person's turn played by the bot (VDC63-1 turn 31, 2026-12-21): Warleader's
 * Call and two creatures finished three opponents, and was refused.
 */

import { expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { GameState } from "../state.js";
import { A, B, spawn, table } from "./harness.js";

it("a planned line that wins is safe, whatever it taps", () => {
  const { game } = table({ life: 20 });
  const birds = spawn(game, "Birds of Paradise", A);
  spawn(game, "Hill Giant", B);
  const bot = new EvalBotController(A, game.registry, {}) as unknown as {
    tapGuard: unknown;
    crackbackLethal: () => boolean;
    tapsIntoCrackback: () => boolean;
    endsCovered: () => boolean;
    lineSafe(line: unknown, budget: unknown): boolean;
  };
  // A guard up, and every step tapping into a swing back that kills us.
  bot.tapGuard = { grown: false, cautious: false };
  bot.crackbackLethal = () => false;
  bot.tapsIntoCrackback = () => true;
  bot.endsCovered = () => false;
  const step: Action = { type: "activate-ability", player: A, source: birds, abilityIndex: 0, targets: [] };
  const lineTo = (end: GameState) => ({ steps: [step], before: [game.state], boards: [""], value: 0, end });
  expect(bot.lineSafe(lineTo(game.state), {})).toBe(false);
  expect(bot.lineSafe(lineTo({ ...game.state, result: { ...game.state.result, over: true, winner: A } }), {})).toBe(true);
  expect(bot.lineSafe(lineTo({ ...game.state, result: { ...game.state.result, over: true, winner: B } }), {})).toBe(false);
});
