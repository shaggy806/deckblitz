/**
 * A bot asked which token to copy ("populate") doesn't take the token doubler
 * whose copies would have the next token come out in the thousands: the game
 * itself, not only its look-ahead, then stands still (`bot/runaway-copies.ts`,
 * the bots' Family Matters deck, 2026-12-23).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import type { ObjectId } from "../primitives.js";
import { A, spawn, table, toStep } from "./harness.js";

const registry = createDefaultRegistry();

/** Alice's combat with a Nesting Dovehawk token and `doublers` Exalted Sunborn
 * tokens: what `Bot` has the Dovehawk's trigger copy. */
function copied(doublers: number, Bot: typeof HeuristicBotController): string {
  const { game } = table({ openingHandSize: 0 });
  const token = (name: string): ObjectId => {
    const id = spawn(game, name, A);
    game.state.objects[id]!.isToken = true;
    return id;
  };
  token("Nesting Dovehawk");
  for (let i = 0; i < doublers; i += 1) token("Exalted Sunborn");
  game.dispatch({ type: "pass-priority", player: A });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-permanents" || s.turn.step === "postcombat-main");
  const answer = new Bot(A, registry).act(game.controllerView(A));
  if (answer.type !== "choose-permanents") throw new Error(`asked for a token, answered ${answer.type}`);
  return game.state.objects[answer.permanents[0]!]!.cardName;
}

describe("a token doubler to copy", () => {
  it("is left alone where its copies would make the next token thousands", () => {
    expect(copied(3, EvalBotController)).toBe("Nesting Dovehawk");
    expect(copied(3, HeuristicBotController)).toBe("Nesting Dovehawk");
  });

  it("is still there to copy with one out", () => {
    const { game } = table({ openingHandSize: 0 });
    toStep(game, "precombat-main");
    expect(["Nesting Dovehawk", "Exalted Sunborn"]).toContain(copied(1, EvalBotController));
  });
});
