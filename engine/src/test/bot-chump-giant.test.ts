import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { A, B, spawn, table } from "./harness.js";

/**
 * A board that threatens more than being dead costs is still better than being
 * dead. At 17 life with a chump at hand a seat let Jumbo Cactuar through: its
 * 10,004 power read as a threat of 11,797 once blocked, and a seat out of the
 * game counted 10,000 (kept game NWKWH-1 turn 27, 2026-12-28).
 */
describe("a 10,000-power attacker with others still in the game", () => {
  it("is chumped", () => {
    const { game } = table({ players: 3, life: 17 });
    const cadet = spawn(game, "Eager Cadet");
    const cactuar = spawn(game, "Jumbo Cactuar", B);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
    game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: cactuar, defender: A }] });
    game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === A);
    const blocks = new EvalBotController(A, game.registry).declareBlockers(game.controllerView(A));
    expect(blocks).toEqual([{ blocker: cadet, attacker: cactuar }]);
  });
});
