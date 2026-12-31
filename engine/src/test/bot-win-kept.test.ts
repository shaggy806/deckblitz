import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

/** Alice's first main phase at 40 life, her hand put back: the mana on her
 * board is all there is. */
const emptyHanded = (): Game => {
  const { game } = table({ life: 40 });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  return game;
};

/** Alice's first turn played by v2, and whether it wins the game. */
const wins = (game: Game): boolean => {
  const bot = new EvalBotController(A, game.registry);
  for (let i = 0; i < 80; i += 1) {
    game.advanceUntil((s) => s.result.over || s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
    if (game.state.result.over || game.state.turn.number > 1) break;
    game.dispatch(bot.act(game.controllerView(A)));
  }
  return game.state.result.over && game.state.result.winner === A;
};

/**
 * The play that opens a win was made and the win forgotten: with a permanent
 * that rewards casting out, the look-ahead casts the hand before it attacks, so
 * passing on to combat no longer looked like winning, and a spell took the mana
 * Propaganda asks (kept game 745Q7-1 turn 24, 2026-12-28).
 */
describe("a win one activation opens, with just the mana for the attack tax left", () => {
  const board = (): Game => {
    const game = emptyHanded();
    lands(game, "Plains", 6);
    spawn(game, "Rogue's Passage");
    spawn(game, "Craw Wurm");
    spawn(game, "Young Pyromancer");
    toHand(game, "Raise the Alarm");
    game.state.players[B].life = 6;
    spawn(game, "Propaganda", B);
    for (let i = 0; i < 3; i += 1) spawn(game, "Guardian Lions", B);
    return game;
  };

  it("goes on to combat with it", () => {
    expect(wins(board())).toBe(true);
  });
});

/**
 * Tifa Lockhart's power is doubled as a land enters, so what is added to it
 * first is doubled too. Invigorate waited for blocks as a pump does and the
 * Forest went down before it: 8 and 4 where 8 with 4 first is a kill (kept game
 * H6UYP-1 turn 9, 2026-12-28).
 */
describe("a pump spell with a doubling land drop to come", () => {
  const board = (life: number): Game => {
    const game = emptyHanded();
    lands(game, "Forest", 2);
    spawn(game, "Tifa Lockhart");
    toHand(game, "Forest");
    toHand(game, "Giant Growth");
    game.state.players[B].life = life;
    return game;
  };

  it("is cast before the land where that wins", () => {
    // 1/2 and trample: three more first and the land make 8, the land first
    // and then three make 5.
    expect(wins(board(8))).toBe(true);
  });

  it("isn't needed where the land alone wins", () => {
    expect(wins(board(2))).toBe(true);
  });
});
