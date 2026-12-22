/**
 * A permanent that pays off for each creature entering goes down before the
 * creatures (`payoffFirst`), whatever asks a question on the way, and of
 * several the one that sees the others. From a person's turns in the kept
 * games played by the bot (VDC63-1 turn 31, CD82Z-2 turn 29, 2026-12-21).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController, type PlayerController } from "../controller.js";
import type { Game } from "../game.js";
import { A, spawn, table, toHand } from "./harness.js";

const SEATS: Readonly<Record<string, (game: Game) => PlayerController>> = {
  v1: (game) => new HeuristicBotController(A, game.registry),
  v2: (game) => new EvalBotController(A, game.registry, { maxSimulations: 60 }),
};

/** The spells each bot casts from `hand` this turn, in order. */
function order(board: readonly string[], hand: readonly string[], commander?: string): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(SEATS).map(([name, seat]) => {
      const { game } = table({ players: 4, life: 40, openingHandSize: 0, ...(commander !== undefined ? { commanders: [commander] } : {}) });
      for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
      for (const card of board) spawn(game, card, A);
      if (commander !== undefined) game.debugMove(game.state.zones.shared.command[0]!, "battlefield");
      for (const card of hand) toHand(game, card);
      const bot = seat(game);
      const cast: string[] = [];
      for (let i = 0; i < 60; i++) {
        game.advanceUntil((s) => s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
        if (game.state.turn.step !== "precombat-main") break;
        const action = bot.act(game.controllerView(A));
        if (action.type === "cast-spell") cast.push(game.state.objects[action.card]!.cardName);
        game.dispatch(action);
      }
      return [name, cast];
    }),
  );
}

const LANDS = ["Mountain", "Mountain", "Mountain", "Plains", "Plains", "Plains", "Mountain", "Plains"];

describe("of several payoffs for creatures entering", () => {
  it("the one that sees the others goes first", () => {
    // An enchantment, so neither creature sees it; each of them enters under it.
    for (const cast of Object.values(order(LANDS, ["Molten Gatekeeper", "Suture Priest", "Warleader's Call"]))) {
      expect(cast[0]).toBe("Warleader's Call");
      expect(cast).toHaveLength(3);
    }
  });
});

describe("a payoff with a question on the way to what follows", () => {
  it("goes first all the same", () => {
    // Every spell cast exiles Norin the Wary, and his owner is asked whether
    // he goes to the command zone instead.
    for (const cast of Object.values(order(LANDS, ["Hill Giant", "Impact Tremors"], "Norin the Wary"))) {
      expect(cast).toEqual(["Impact Tremors", "Hill Giant"]);
    }
  });
});
