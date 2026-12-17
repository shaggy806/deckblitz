import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { ObjectId } from "../primitives.js";
import { A, B, spawn, table } from "./harness.js";

/**
 * Passes made because something else scored the same, where the something
 * else was free (64 random-deck games, 2026-12-17): what v2 does in its own
 * second main phase.
 */
function afterCombat(setup: (game: ReturnType<typeof table>["game"]) => void): string {
  const { game } = table({ life: 40, deck: "Craw Wurm", step: "postcombat-main" });
  game.state.zones.perPlayer[A]!.hand = [];
  setup(game);
  const action = new EvalBotController(A, game.registry, {}).act(game.controllerView(A));
  const id = (action as { card?: ObjectId; source?: ObjectId }).card ?? (action as { source?: ObjectId }).source;
  return id === undefined ? action.type : game.state.objects[id]!.cardName;
}

describe("a play that scores what passing does", () => {
  it("is a planeswalker's plus, though it dies next turn either way", () => {
    expect(
      afterCombat((game) => {
        game.state.objects[spawn(game, "Gideon, Champion of Justice", A)]!.counters = { loyalty: 4 };
        for (let i = 0; i < 4; i += 1) game.state.objects[spawn(game, "Craw Wurm", B)]!.summoningSick = false;
      }),
    ).toBe("Gideon, Champion of Justice");
  });

  it("is an Equipment that costs nothing", () => {
    expect(
      afterCombat((game) => {
        spawn(game, "Grizzly Bears", A);
        game.debugSpawn("Paradise Mantle", A, "hand");
      }),
    ).toBe("Paradise Mantle");
  });

  it("is never the equip of the creature that already wears it", () => {
    expect(
      afterCombat((game) => {
        for (let i = 0; i < 3; i += 1) spawn(game, "Plains", A);
        const bears = spawn(game, "Grizzly Bears", A);
        game.state.objects[spawn(game, "Sword of the Animist", A)]!.attachedTo = bears;
      }),
    ).toBe("pass-priority");
  });
});
