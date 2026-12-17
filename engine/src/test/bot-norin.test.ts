import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { A, B, enter, spawn, table } from "./harness.js";

/**
 * Norin the Wary is exiled whenever a player casts a spell and returns at the
 * next end step: gone for a moment, and home before anyone swings. Read while
 * he was away, every spell "left us dead to the swing back", and the bot
 * passed with the mana up (a live game, B793A-1 turn 25, 2026-12-17).
 */
describe("a blocker that is back by the end of the turn", () => {
  it("doesn't stop a spell being cast", () => {
    const { game } = table({ life: 40, deck: "Mountain" });
    for (let i = 0; i < 3; i += 1) spawn(game, "Mountain", A);
    enter(game, "Norin the Wary", A);
    enter(game, "Colossal Dreadmaw", B);
    game.state.objects[enter(game, "Grizzly Bears", B)]!.tapped = false;
    game.state.players[A]!.life = 10;
    game.state.zones.perPlayer[A]!.hand = [];
    game.debugSpawn("Mind Stone", A, "hand");
    const action = new EvalBotController(A, game.registry, {}).act(game.controllerView(A));
    expect(action.type).toBe("cast-spell");
  });
});
