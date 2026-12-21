/**
 * Which land goes down on a turn with more to cast than two spells: the one
 * that leaves the most mana to spend (`manaSpendable`), a land that enters
 * tapped only where it costs nothing. From a person's turns in the kept games
 * played by the bot (RH9MY-1 turn 15, E8TXS-1 turns 12 and 32, 2026-12-20/21).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { HeuristicBotController, type PlayerController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, spawn, table, toHand } from "./harness.js";

const SEATS: Readonly<Record<string, (game: Game) => PlayerController>> = {
  v1: (game) => new HeuristicBotController(A, game.registry),
  v2: (game) => new EvalBotController(A, game.registry, { maxSimulations: 60 }),
};

/** The land each bot plays from `hand` with `board` in play. */
function landPlayed(board: readonly string[], hand: readonly string[]): string[] {
  return Object.values(SEATS).map((seat) => {
    const { game } = table({ players: 4, life: 40, openingHandSize: 0 });
    for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
    for (const name of board) spawn(game, name, A);
    for (const name of hand) toHand(game, name);
    const action = seat(game).act(game.controllerView(A));
    return action.type === "play-land" ? game.state.objects[action.card]!.cardName : action.type;
  });
}

describe("the land for a turn with three spells to cast", () => {
  const board = ["Mountain", "Island", "Radiant Summit"];

  it("is the untapped one when it pays for another mana rock", () => {
    // Four lands: Talisman, the Signet off what is left, and Search for
    // Dagger off the two of them. Three lands stop at two of the three.
    const hand = ["Temple of Triumph", "Plains", "Talisman of Creativity", "Boros Signet", "Search for Dagger"];
    expect(landPlayed(board, hand)).toEqual(["Plains", "Plains"]);
  });

  it("is the tapped one when the mana would go unspent", () => {
    // Three lands already pay for the Talisman, and nothing costs one.
    expect(landPlayed(board, ["Temple of Triumph", "Plains", "Talisman of Creativity"])).toEqual([
      "Temple of Triumph",
      "Temple of Triumph",
    ]);
  });
});

describe("a land searched for", () => {
  it("is found, whatever the search makes of finding none", () => {
    // A lucky draw after finding none outscored the land. Here finding none
    // always does: to these weights a card left in the library is worth more.
    const { game } = table({ life: 40, deck: "Island" });
    for (let i = 0; i < 4; i++) spawn(game, "Island", A);
    spawn(game, "Hill Giant", B);
    const wilds = spawn(game, "Evolving Wilds", A);
    game.dispatch({ type: "activate-ability", player: A, source: wilds, abilityIndex: 0, targets: [] });
    game.advanceUntil((s) => s.awaiting !== null);
    const weights = { ...DEFAULT_WEIGHTS, library: 50 };
    const answer = new EvalBotController(A, game.registry, { maxSimulations: 60, weights }).act(game.controllerView(A));
    expect(answer.type === "choose-from-zone" ? answer.chosen : answer.type).toHaveLength(1);
  });
});
