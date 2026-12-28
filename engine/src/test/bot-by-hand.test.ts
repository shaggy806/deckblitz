import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

/**
 * Mana paid by hand (Simian Spirit Guide, a charged Jeweled Amulet) went to the
 * first spell it made castable, a hand's before the command zone's: Chaos Warp
 * at a Fellwar Stone, with the commander there to cast (kept game PGPXN-1 turn
 * 7, 2026-12-28).
 */
const casts = (hand: readonly string[], commanders: readonly string[] = []): readonly string[] => {
  const { game } = table({ life: 40, commanders });
  lands(game, "Mountain", 2);
  spawn(game, "Fellwar Stone", B, { tapped: true });
  for (const name of hand) toHand(game, name);
  const bot = new EvalBotController(A, game.registry);
  const done: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    game.advanceUntil((s) => s.result.over || s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
    if (game.state.result.over || game.state.turn.number > 1) break;
    const action = bot.act(game.controllerView(A));
    if (action.type === "cast-spell") done.push(game.state.objects[action.card]!.cardName);
    game.dispatch(action);
  }
  return done;
};

describe("a third mana paid by hand", () => {
  it("goes to the better of two spells it would cast", () => {
    expect(casts(["Chaos Warp", "Goblin Rabblemaster", "Simian Spirit Guide"])).toEqual(["Goblin Rabblemaster"]);
    expect(casts(["Goblin Rabblemaster", "Chaos Warp", "Simian Spirit Guide"])).toEqual(["Goblin Rabblemaster"]);
  });

  it("goes to the commander over a removal spell with a rock to aim at", () => {
    expect(casts(["Chaos Warp", "Simian Spirit Guide"], ["Slicer, Hired Muscle"])).toEqual(["Slicer, Hired Muscle"]);
  });
});
