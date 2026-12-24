/**
 * A kill is judged on the board the attack makes, its triggers resolved
 * (`EvalBotController.attackedBoards`): 14 attacks of kept games it changes,
 * played on over 12 deals each, came to 16.7 ± 8.0 points of win chance more
 * (the misplay hunt of 2026-12-24).
 */
import { describe, expect, it } from "vitest";
import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, spawn, table } from "./harness.js";

/** How many creatures Alice's bot sends at each player. */
const sent = (game: Game): Partial<Record<PlayerId, number>> => {
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
  const at: Partial<Record<PlayerId, number>> = {};
  for (const d of new EvalBotController(A, game.registry).declareAttackers(game.controllerView(A))) {
    at[d.defender as PlayerId] = (at[d.defender as PlayerId] ?? 0) + (d.count ?? game.state.objects[d.attacker].stackCount ?? 1);
  }
  return at;
};

describe("a kill that the attack's own triggers make", () => {
  it("is taken where they grow what attacks", () => {
    // Shared Animosity makes each of four 2/1 Soldiers a 5/1: two are blocked,
    // and ten come through at 8 life. As they stand it is four.
    const { game } = table({ players: 4, life: 40 });
    spawn(game, "Shared Animosity");
    for (let i = 0; i < 4; i += 1) spawn(game, "Elite Vanguard");
    for (const p of [B, C]) for (let i = 0; i < 2; i += 1) spawn(game, "Craw Wurm", p);
    game.state.players[C].life = 8;
    expect(sent(game)[C]).toBe(4);
  });
});
