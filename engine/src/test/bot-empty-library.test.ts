import { describe, expect, it } from "vitest";

import { evaluateState } from "../bot/evaluate.js";
import { losesToNextDraw, standsBeforeTheDraw } from "../bot/next-upkeep.js";
import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// An EDHREC Bracket 1 average deck, 2026-12-19: Flubs, the Fool sat on an
// empty library behind Eruth, Tormented Prophet, attacked with her and lost
// to its next draw (rule 104.3c).
const board = (library: number, ...mine: string[]): Game => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  game.state.zones.perPlayer[A].library = game.state.zones.perPlayer[A].library.slice(0, library);
  for (const name of mine) game.debugSpawn(name, A, "battlefield");
  invalidateComputedCache();
  return game;
};

describe("an empty library and the next draw", () => {
  it("loses to it with nothing in the way", () => {
    expect(losesToNextDraw(board(0).state, registry, A)).toBe(true);
    expect(losesToNextDraw(board(0, "Grizzly Bears").state, registry, A)).toBe(true);
  });

  it("doesn't with a card left, or for the opponent", () => {
    expect(losesToNextDraw(board(1).state, registry, A)).toBe(false);
    expect(losesToNextDraw(board(0).state, registry, B)).toBe(false);
  });

  it("doesn't behind a draw replaced or a draw step skipped", () => {
    for (const name of ["Eruth, Tormented Prophet", "Laboratory Maniac", "Necropotence"]) {
      expect(losesToNextDraw(board(0, name).state, registry, A), name).toBe(false);
    }
  });

  it("still does where the replacement draws", () => {
    expect(losesToNextDraw(board(0, "Thought Reflection").state, registry, A)).toBe(true);
  });

  it("doesn't while an opponent's permanent stops every draw, and does behind their Necropotence", () => {
    const spared = board(0);
    spared.debugSpawn("Maralen of the Mornsong", B, "battlefield");
    expect(losesToNextDraw(spared.state, registry, A)).toBe(false);
    const theirs = board(0);
    theirs.debugSpawn("Necropotence", B, "battlefield");
    expect(losesToNextDraw(theirs.state, registry, A)).toBe(true);
  });

  it("isn't called lost while every opponent's library is as empty", () => {
    const game = board(0);
    game.state.zones.perPlayer[B].library = [];
    expect(losesToNextDraw(game.state, registry, A)).toBe(false);
  });

  it("names what stands before the draw, and nothing while a card is left", () => {
    const empty = board(0, "Eruth, Tormented Prophet", "Grizzly Bears");
    const kept = [...standsBeforeTheDraw(empty.state, registry, A)].map((id) => empty.state.objects[id].cardName);
    expect(kept).toEqual(["Eruth, Tormented Prophet"]);
    expect(standsBeforeTheDraw(board(5, "Eruth, Tormented Prophet").state, registry, A).size).toBe(0);
  });

  it("scores the seat as out of the game", () => {
    const doomed = evaluateState(board(0, "Grizzly Bears").state, registry, A);
    const behindEruth = evaluateState(board(0, "Grizzly Bears", "Eruth, Tormented Prophet").state, registry, A);
    expect(behindEruth - doomed).toBeGreaterThan(50);
  });
});
