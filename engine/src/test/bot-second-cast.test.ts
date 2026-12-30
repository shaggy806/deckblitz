import { describe, expect, it } from "vitest";

import { withHiddenCards } from "../bot/determinize.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { playerFeatures } from "../bot/features.js";
import { observe, seatMemory } from "../bot/seat-memory.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, activate, cast, lands, spawn, table, toHand } from "./harness.js";

/**
 * Approach of the Second Sun wins the game the second time it is cast, and
 * goes seventh from the top the first: seven life for a card and seven mana by
 * any rollout, and level with passing. Full bots held it, castable, for 13 and
 * 8 turns of theirs (297 games with players' own decks, 2026-12-30).
 */
describe("a spell that wins the game the second time it is cast", () => {
  const APPROACH = "Approach of the Second Sun";
  const board = (): Game => {
    const { game } = table({ players: 3, deck: "Plains" });
    lands(game, "Plains", 7);
    game.state.zones.perPlayer[A].hand = [];
    return game;
  };
  const winAhead = (game: Game, asked: PlayerId = A): number => playerFeatures(game.state, game.registry, A, asked === A, 8).winAhead;

  it("is cast for the second cast to come", () => {
    const game = board();
    const approach = toHand(game, APPROACH);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(action).toMatchObject({ type: "cast-spell", card: approach });
  });

  it("is a win by how many draws it is away, once it has been cast, to everyone at the table", () => {
    const game = board();
    const approach = toHand(game, APPROACH);
    expect(winAhead(game)).toBe(0);
    cast(game, approach);
    const zones = game.state.zones.perPlayer[A];
    expect(zones.library.indexOf(approach)).toBe(6);
    for (const asked of [A, B]) expect(winAhead(game, asked)).toBeCloseTo(0.25, 2);
    zones.library = zones.library.slice(4);
    expect(winAhead(game)).toBeCloseTo(0.55, 2);
    // Back in hand, where only its owner knows it is.
    zones.hand = [approach];
    zones.library = zones.library.filter((id) => id !== approach);
    expect(winAhead(game)).toBe(1);
  });

  it("stays seventh from the top in the deal a seat plans on, until the library is shuffled", () => {
    const game = board();
    const memories = [A, B, C].map((p) => [p, seatMemory()] as const);
    const look = (): void => memories.forEach(([p, memory]) => observe(memory, game.state, game.registry, p));
    const approach = toHand(game, APPROACH);
    look();
    cast(game, approach);
    look();
    const places = (): number[] =>
      memories.map(([p, memory]) => withHiddenCards(game.state, game.registry, p, { memory }).zones.perPlayer[A].library.indexOf(approach));
    expect(places()).toEqual([6, 6, 6]);
    lands(game, "Plains", 2);
    activate(game, spawn(game, "Elixir of Immortality"));
    look();
    expect(places().every((at) => at === 6)).toBe(false);
    expect(winAhead(game)).toBe(0);
  });
});
