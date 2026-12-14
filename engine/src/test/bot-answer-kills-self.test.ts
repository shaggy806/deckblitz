/**
 * An answer that kills the bot outright ranks with the answers that leave it
 * dead to the swing back (`OPEN_ANSWER`), not above them: a random-deck game,
 * 2026-12-14, where Kaervek the Merciless's seat, dead to an attack whatever
 * it did, aimed Kaervek's damage at itself.
 */
import { describe, expect, it } from "vitest";
import { EvalBotController } from "../bot/eval-bot.js";
import { B, C, cast, lands, spawn, table, toHand } from "./harness.js";

describe("a target answer that kills the bot itself", () => {
  it("is not taken over answers that leave it dead to the swing back", () => {
    const { game } = table({ players: 3 });
    // Alice casts, Bob is next and Carol, the bot, after him: the rollout stops
    // with Bob's turn begun, his two Wurms against her one blocker. She is dead
    // to that swing whatever Kaervek hits.
    game.state.players[C].life = 2;
    spawn(game, "Kaervek the Merciless", C);
    spawn(game, "Craw Wurm", B);
    spawn(game, "Craw Wurm", B);
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"), { settle: false });
    expect(game.state.awaiting).toMatchObject({ kind: "choose-targets", player: C, cardName: "Kaervek the Merciless" });
    const action = new EvalBotController(C, game.registry).act(game.controllerView(C));
    expect(action).toMatchObject({ type: "choose-targets" });
    expect(action).not.toMatchObject({ targets: [{ kind: "player", player: C }] });
  });
});
