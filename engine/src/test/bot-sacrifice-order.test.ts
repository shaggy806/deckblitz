import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// An EDHREC average deck, 2026-12-14: with Merciless Executioner's edict to
// answer, a Sephiroth deck gave up its commander, and on a later build a 3/2
// token, with a Reassembling Skeleton beside them. What brings itself back
// from the graveyard is what v1 gives up first (`returnsFromGraveyard`).
const board = (): Game => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  return game;
};
const first = (game: Game, eligible: readonly ObjectId[]): string => {
  invalidateComputedCache();
  const picked = new HeuristicBotController(A, registry).chooseSacrifices(game.controllerView(A), eligible, 1);
  return game.state.objects[picked[0]]?.cardName ?? "";
};
const spawn = (game: Game, name: string, who: PlayerId = A): ObjectId => game.debugSpawn(name, who, "battlefield", { summoningSick: false });

describe("what a sacrifice gives up first", () => {
  it("is the creature that returns itself, before a token and a smaller card", () => {
    for (const returning of ["Reassembling Skeleton", "Bloodghast", "Gravecrawler", "Kitchen Finks", "Geralf's Messenger"]) {
      const game = board();
      const ids = [spawn(game, "Hill Giant"), spawn(game, "Saproling Token"), spawn(game, returning), spawn(game, "Grizzly Bears")];
      expect(first(game, ids), returning).toBe(returning);
    }
  });

  it("is not a persist creature that already has its counter", () => {
    const game = board();
    const finks = spawn(game, "Kitchen Finks");
    game.state.objects[finks].counters["-1/-1"] = 1;
    expect(first(game, [finks, spawn(game, "Saproling Token")])).toBe("Saproling Token");
  });

  it("is not a returning card someone else owns, nor a commander", () => {
    const stolen = board();
    const theirs = spawn(stolen, "Reassembling Skeleton", B);
    stolen.state.objects[theirs].controller = A;
    expect(first(stolen, [theirs, spawn(stolen, "Saproling Token")])).toBe("Saproling Token");
    const led = board();
    const commander = spawn(led, "Reassembling Skeleton");
    led.state.objects[commander].isCommander = true;
    expect(first(led, [commander, spawn(led, "Saproling Token")])).toBe("Saproling Token");
  });
});
