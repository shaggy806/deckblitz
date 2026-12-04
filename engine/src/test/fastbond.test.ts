/**
 * Fastbond: "You may play any number of lands on each of your turns. Whenever you play a land,
 * if it wasn't the first land you played this turn, this enchantment deals 1 damage to you."
 * New: `StaticAbility.anyNumberOfLands` (rule 305.2) and the `plays-land` trigger counted by the
 * timing wrapper (`nthEachTurn`, from the journal's `land-played` entries).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, life, nextTurn, settle, spawn, table, toHand, zone } from "./harness.js";

/** The rules' one land a turn (the harness's table allows 99). */
const oneLand = (game: Game): void => {
  game.state.rules = { ...game.state.rules, maxLandsPerTurn: 1 };
};

const playForest = (game: Game, player = A): ObjectId => {
  const card = toHand(game, "Forest", player);
  game.dispatch({ type: "play-land", player, card });
  settle(game);
  return card;
};

describe("Fastbond", () => {
  it("lets you play any number of lands, 1 damage for each after the first", () => {
    const { game } = table();
    oneLand(game);
    spawn(game, "Fastbond");
    const played = [playForest(game), playForest(game), playForest(game)];
    for (const card of played) expect(zone(game, card)).toBe("battlefield");
    expect(life(game, A)).toBe(18);
    expect(game.viewFor(A).players[A].maxLandsThisTurn).toBeNull();
  });

  it("counts a land played before it arrived: the next one is not the first", () => {
    const { game } = table();
    oneLand(game);
    playForest(game);
    spawn(game, "Fastbond");
    playForest(game);
    expect(life(game, A)).toBe(19);
  });

  it("deals nothing for the first land of a turn, and the count starts again next turn", () => {
    const { game } = table();
    oneLand(game);
    spawn(game, "Fastbond");
    playForest(game);
    expect(life(game, A)).toBe(20);
    nextTurn(game);
    nextTurn(game);
    playForest(game);
    expect(life(game, A)).toBe(20);
    playForest(game);
    expect(life(game, A)).toBe(19);
  });

  it("is its controller's alone: an opponent still has one land drop", () => {
    const { game } = table();
    oneLand(game);
    spawn(game, "Fastbond");
    nextTurn(game);
    playForest(game, B);
    expect(() => playForest(game, B)).toThrow(/already played a land/);
    expect(life(game, A)).toBe(20);
  });
});
