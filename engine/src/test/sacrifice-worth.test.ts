/**
 * What a sacrifice is worth to v1 (`effect-worth.ts`): the least of what the
 * player has to give, against what it buys. It was a card whatever they had,
 * so an edict read the same against a token and a six-drop, "you may sacrifice
 * a creature" the same for each, and what the sacrificed creature's power or
 * an exploit brings was a card or nothing.
 */

import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController, type PlayerController } from "../controller.js";
import { effectWorth } from "../effect-worth.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, spawn, table, toHand } from "./harness.js";

const token = (game: Game, player: PlayerId): ObjectId => {
  const id = spawn(game, "Soldier Token", player);
  game.state.objects[id]!.isToken = true;
  return id;
};

/** Four players, a Hill Giant (a 3/3 for four) each but Alice. */
function board(): Game {
  const { game } = table({ players: 4, life: 40 });
  for (const player of game.state.turnOrder) if (player !== A) spawn(game, "Hill Giant", player);
  return game;
}

const worthOf = (game: Game, card: string): number =>
  effectWorth(game.registry.get(card).effect as EffectSpec, {
    state: game.state,
    me: A,
    controller: A,
    targets: [],
    cards: game.registry,
  });

describe("an edict everyone answers (Innocent Blood)", () => {
  it("is worth it with a token to give, or nothing", () => {
    const game = board();
    expect(worthOf(game, "Innocent Blood")).toBeGreaterThan(0);
    token(game, A);
    expect(worthOf(game, "Innocent Blood")).toBeGreaterThan(0);
  });

  it("isn't with only a six-drop to give for their four-drops", () => {
    const game = board();
    spawn(game, "Craw Wurm", A);
    expect(worthOf(game, "Innocent Blood")).toBeLessThan(0);
  });

  it("isn't worth casting when it takes nothing from anyone", () => {
    // Exactly nothing, where an effect that isn't read is 0 and gets cast.
    expect(worthOf(board(), "Simplify")).toBeLessThan(0);
  });
});

const v1 = (game: Game): PlayerController => new HeuristicBotController(A, game.registry);
const v2 = (game: Game): PlayerController => new EvalBotController(A, game.registry, { maxSimulations: 40 });

/** Alice casts `card` with `seat` answering for her; what she drew and gave up. */
function enters(
  card: string,
  mine: readonly string[],
  withToken = false,
  seat = v1,
): { readonly drew: number; readonly gave: string[] } {
  const { game } = table({ life: 40, deck: "Hill Giant" });
  for (let i = 0; i < 4; i++) for (const land of ["Swamp", "Forest", "Island"]) spawn(game, land, A);
  spawn(game, "Hill Giant", B);
  for (const name of mine) spawn(game, name, A);
  if (withToken) token(game, A);
  const spell = toHand(game, card);
  const hand = game.state.zones.perPlayer[A].hand.length;
  const before = game.state.zones.shared.battlefield.map((id) => [id, game.state.objects[id]!.cardName] as const);
  const bot = seat(game);
  game.dispatch({ type: "cast-spell", player: A, card: spell, targets: [] });
  for (let i = 0; i < 20; i++) {
    game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
    if (game.state.awaiting === null) break;
    game.dispatch(bot.act(game.controllerView(A)));
  }
  const left = new Set(game.state.zones.shared.battlefield);
  return {
    drew: game.state.zones.perPlayer[A].hand.length - (hand - 1),
    gave: before.filter(([id]) => !left.has(id)).map(([, name]) => name),
  };
}

describe("a creature given up for what it brings", () => {
  it("is the big one where its power is the cards drawn (Disciple of Freyalise)", () => {
    expect(enters("Disciple of Freyalise", ["Grizzly Bears", "Craw Wurm"])).toEqual({ drew: 6, gave: ["Craw Wurm"] });
  });

  it("is a token to an exploit, never the only real creature (Vulturous Aven)", () => {
    expect(enters("Vulturous Aven", ["Craw Wurm"], true)).toEqual({ drew: 2, gave: ["Soldier Token"] });
    expect(enters("Vulturous Aven", ["Craw Wurm"])).toEqual({ drew: 0, gave: [] });
  });

  it("isn't given to an exploit with nothing to aim it at (Overcharged Amalgam)", () => {
    // "Counter target spell, activated ability, or triggered ability."
    expect(enters("Overcharged Amalgam", [], true).gave).toEqual([]);
  });

  it("is a token to v2 as well, for two cards, and the big one to the Disciple", () => {
    // The evaluation has a 1/1 and two cards within a tenth of a point.
    for (const card of ["Vulturous Aven", "Fell Stinger"]) {
      expect(enters(card, ["Craw Wurm"], true, v2), card).toEqual({ drew: 2, gave: ["Soldier Token"] });
      expect(enters(card, ["Craw Wurm"], false, v2), card).toEqual({ drew: 0, gave: [] });
    }
    expect(enters("Disciple of Freyalise", ["Grizzly Bears", "Craw Wurm"], false, v2)).toEqual({ drew: 6, gave: ["Craw Wurm"] });
  });
});
