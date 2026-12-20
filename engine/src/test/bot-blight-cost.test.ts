import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { A, B, lands, registryOf, spawn, table, toHand } from "./harness.js";

// Which of our creatures a blight's -1/-1 counters go on (rule 701.68a) is a
// cost, and v1 puts it where it costs least. v2 used to search the answers:
// Soul Immolation for eleven went on It That Betrays, 11/11, over a 4/2, on
// what its rollout's attack happened to leave (a person's turn in the kept
// game NHUCG-1, turn 37, played by the bot on 2026-12-20). The choice is
// v1's now, unsearched.

describe("a blight's creature is the cheapest one, unsearched", () => {
  it("answers with the small creature and plays nothing out", () => {
    const { game } = table({ players: 2 });
    lands(game, "Mountain", 8);
    spawn(game, "Craw Wurm");
    const small = spawn(game, "Hill Giant");
    for (const name of ["Grizzly Bears", "Hill Giant"]) spawn(game, name, B);
    const spell = toHand(game, "Soul Immolation");
    // X = 4: either creature dies of it.
    game.dispatch({ type: "cast-spell", player: A, card: spell, targets: [], xValue: 4 });
    expect(game.state.awaiting?.kind).toBe("choose-permanents");
    const bot = new EvalBotController(A, registryOf(game));
    const action = bot.act(game.controllerView(A));
    expect(action).toMatchObject({ type: "choose-permanents", permanents: [small] });
    expect(bot.lastDecision?.simulations ?? 0).toBe(0);
  });
});
