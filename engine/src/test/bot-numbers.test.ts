/**
 * A number a bot chooses by what it does (`HeuristicBotController.chooseNumber`):
 * life paid as a permanent enters for its size (`lifeToSpend`), a sweep of
 * the permanents with that mana value (`numberSweepingMost`), and cards
 * drawn, for life or not. Until 2026-12-20 every one was the least allowed,
 * in every rollout too: Diminishing Returns drew nothing, Void destroyed what
 * cost 0, Minion of the Wastes entered as a 0/0, so none of them was cast,
 * and Phyrexian Processor was cast for nothing (`bot:probe -- numbers`).
 */
import { describe, expect, it } from "vitest";
import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, cast, spawn, table } from "./harness.js";

/** What v1 names for the number Alice is asked as `name` resolves or enters. */
function numberFor(game: Game, name: string, targets?: readonly { kind: "player"; player: typeof B }[]): number | undefined {
  cast(game, game.debugSpawn(name, A, "hand"), { settle: false, ...(targets !== undefined ? { targets } : {}) });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-number");
  const answer: Action = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
  return answer.type === "choose-number" ? answer.number : undefined;
}

function withLands(life: number, land = "Swamp", players: 2 | 4 = 2): Game {
  const { game } = table({ life, players });
  for (let i = 0; i < 7; i++) spawn(game, land, A);
  for (const other of ["Mountain", "Plains"]) spawn(game, other, A);
  return game;
}

describe("life paid as a permanent enters", () => {
  it("is a third of her life above the floor, with nothing against her", () => {
    expect(numberFor(withLands(40), "Minion of the Wastes")).toBe(10);
    expect(numberFor(withLands(20), "Minion of the Wastes")).toBe(4);
  });

  it("keeps the opponents' power against her", () => {
    const game = withLands(30);
    for (let i = 0; i < 3; i++) spawn(game, "Craw Wurm", B);
    // 18 power across the table: a third of the 12 above it.
    expect(numberFor(game, "Minion of the Wastes")).toBe(4);
  });

  it("is v1's for Phyrexian Processor, whose tokens come after every rollout", () => {
    const game = withLands(40, "Plains");
    cast(game, game.debugSpawn("Phyrexian Processor", A, "hand"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-number");
    const answer = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(answer).toMatchObject({ type: "choose-number", number: 10 });
  });
});

describe("a sweep of the permanents with the number's mana value", () => {
  it("names the mana value of the opponent's creatures, not hers or none", () => {
    const game = withLands(20);
    spawn(game, "Hill Giant", A);
    for (let i = 0; i < 4; i++) spawn(game, "Grizzly Bears", B);
    expect(numberFor(game, "Void", [{ kind: "player", player: B }])).toBe(2);
  });

  it("names a value that takes none of hers where every other would", () => {
    const game = withLands(20);
    spawn(game, "Grizzly Bears", A);
    spawn(game, "Hill Giant", A);
    expect([2, 4]).not.toContain(numberFor(game, "Void", [{ kind: "player", player: B }]));
  });
});

describe("cards drawn for the number", () => {
  it("draws all seven Diminishing Returns allows into an empty hand", () => {
    expect(numberFor(withLands(20, "Island"), "Diminishing Returns")).toBe(7);
  });

  it("pays Necrodominance for what her hand has room for", () => {
    const game = withLands(40);
    spawn(game, "Necrodominance", A);
    game.state.zones.perPlayer[A].hand = [];
    game.debugSpawn("Grizzly Bears", A, "hand");
    game.advanceUntil((s) => s.awaiting?.kind === "choose-number");
    const answer = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
    // A maximum hand size of five, one card in it: four, well within the 10
    // of her 40 life she would spend.
    expect(answer).toMatchObject({ type: "choose-number", number: 4 });
  });
});
