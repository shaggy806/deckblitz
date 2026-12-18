import { describe, expect, it } from "vitest";

import { HeuristicBotController } from "../controller.js";
import { A, B, blockOffer, spawn, table } from "./harness.js";

/**
 * v1's blocks, which stand in for every defender in v2's look-ahead: a chump
 * is owed when all that is coming is lethal, the attackers nothing of ours
 * can block included (2026-12-17).
 */
function blocks(life: number): number {
  const { game, a } = table({ life: 40, deck: "Forest" });
  const attackers = ["Serra Angel", "Serra Angel", "Craw Wurm"].map((name) => {
    const id = spawn(game, name, A);
    game.state.objects[id]!.summoningSick = false;
    return id;
  });
  spawn(game, "Grizzly Bears", B);
  game.state.players[B]!.life = life;
  blockOffer(game, a, attackers);
  return new HeuristicBotController(B, game.registry).declareBlockers(game.controllerView(B)).length;
}

describe("a chump block to stay alive", () => {
  it("counts the fliers we can't block", () => {
    // Two Serra Angels and a Craw Wurm are 14: the Bears chump the Wurm at 14 life.
    expect(blocks(14)).toBe(1);
  });
  it("isn't made with life to spare", () => {
    expect(blocks(30)).toBe(0);
  });
});
