/**
 * A landfall permanent before the land drop, however it comes onto the
 * battlefield (`EvalBotController.bringsLandfall`): only one cast from the hand
 * was waited for, and Avenger of Zendikar came back through Conduit of Worlds
 * after the Forest, twelve Plants without a counter (36GX2-1 turn 44,
 * 2026-12-28).
 */
import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import { A, lands, spawn, table, toGraveyard, toHand } from "./harness.js";

/** Alice's main phase with `count` Forests and a Forest in hand, nothing else. */
const board = (count: number): Game => {
  const { game } = table({ life: 40 });
  const own = game.state.zones.perPlayer[A];
  for (const id of own.hand) game.state.objects[id]!.zone = "library";
  own.library.push(...own.hand);
  own.hand.length = 0;
  lands(game, "Forest", count);
  toHand(game, "Forest");
  return game;
};

/** What her bot does first, by the card it is of. */
const first = (game: Game): string => {
  const action: Action = new EvalBotController(A, game.registry).act(game.controllerView(A));
  const id = action.type === "activate-ability" ? action.source : action.type === "cast-spell" || action.type === "play-land" ? action.card : undefined;
  return id === undefined ? action.type : `${action.type} ${game.state.objects[id]!.cardName}`;
};

describe("a landfall permanent that comes back goes before the land drop", () => {
  it("cast from the graveyard by Conduit of Worlds", () => {
    const game = board(8);
    spawn(game, "Conduit of Worlds");
    toGraveyard(game, "Avenger of Zendikar");
    expect(first(game)).toBe("activate-ability Conduit of Worlds");
  });

  it("returned by a spell", () => {
    const game = board(3);
    lands(game, "Swamp", 1);
    toHand(game, "Reanimate");
    toGraveyard(game, "Avenger of Zendikar");
    expect(first(game)).toBe("cast-spell Reanimate");
  });

  it("not where the land is what pays for it", () => {
    const game = board(6);
    spawn(game, "Conduit of Worlds");
    toGraveyard(game, "Avenger of Zendikar");
    expect(first(game)).toBe("play-land Forest");
  });

  it("nor for a creature the land does nothing for", () => {
    const game = board(8);
    spawn(game, "Conduit of Worlds");
    toGraveyard(game, "Craw Wurm");
    expect(first(game)).toBe("play-land Forest");
  });
});
