import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { findsNothing } from "../bot/empty-search.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, lands, spawn, table, toGraveyard, toHand, toLibrary } from "./harness.js";

/**
 * A search of our own library that no card there fits (`bot/empty-search.ts`)
 * is left alone by whatever acts without playing the move out: v1, v2 once
 * its clock has run out, and the shortcut that cracks a fetch land.
 */

/** Alice in her first main phase with nothing in hand and `library` as hers. */
const position = (library: readonly string[]): Game => {
  const { game } = table({ step: "precombat-main" });
  const zones = game.state.zones.perPlayer[A];
  zones.hand = [];
  zones.library = [];
  zones.library = library.map((name) => toLibrary(game, name));
  return game;
};
const empty = (game: Game, name: string, ability?: number): boolean => {
  const def = game.registry.get(name);
  return findsNothing(game.state, game.registry, A, ability === undefined ? def.effect : def.activated?.[ability]?.effect);
};
/** v2 with a clock that runs out during its first rollout, so it answers as v1 would. */
const outOfTime = (game: Game): EvalBotController => {
  let reads = 0;
  return new EvalBotController(A, game.registry, { timeBudgetMs: 1000, now: () => ((reads += 1) <= 3 ? 0 : 5000) });
};

describe("a search that can't find anything", () => {
  it("counts the creature cards in our graveyard for Mausoleum Secrets", () => {
    const game = position(["Typhoid Rats", "Craw Wurm", "Swamp"]);
    expect(empty(game, "Mausoleum Secrets")).toBe(true);
    toGraveyard(game, "Grizzly Bears");
    expect(empty(game, "Mausoleum Secrets")).toBe(false);
  });

  it("knows what is left in the library", () => {
    const none = position(["Hill Giant", "Divination", "Command Tower"]);
    const some = position(["Hill Giant", "Divination", "Forest"]);
    for (const name of ["Rampant Growth", "Cultivate"]) {
      expect(empty(none, name), name).toBe(true);
      expect(empty(some, name), name).toBe(false);
    }
  });

  it("leaves out what can't be read before the spell is paid for", () => {
    // The mana value of what is sacrificed, and X: any creature might fit.
    const some = position(["Craw Wurm"]);
    const none = position(["Divination", "Forest"]);
    for (const [name, ability] of [["Green Sun's Zenith"], ["Eldritch Evolution"], ["Birthing Pod", 0], ["Pyre of Heroes", 0]] as const) {
      expect(empty(some, name, ability), name).toBe(false);
      expect(empty(none, name, ability), name).toBe(true);
    }
  });

  it("is never one that does something else as well, or searches someone else's library", () => {
    const game = position(["Divination"]);
    // A basic land and 2 life; a creature card out of an opponent's library.
    expect(empty(game, "Aang's Journey")).toBe(false);
    expect(empty(game, "Bribery")).toBe(false);
    expect(empty(game, "Divination")).toBe(false);
  });

  it("is not cast by v1, nor by v2 out of time", () => {
    const casts = (library: string): string[] => {
      const game = position([library, "Divination"]);
      lands(game, "Forest", 4);
      toHand(game, "Rampant Growth");
      return [new HeuristicBotController(A, game.registry), outOfTime(game)].map((bot) => bot.act(game.controllerView(A)).type);
    };
    expect(casts("Forest")).toEqual(["cast-spell", "cast-spell"]);
    expect(casts("Hill Giant")).not.toContain("cast-spell");
  });

  it("isn't worth a fetch land, for v1 or for v2 with time to think", () => {
    const cracks = (library: string): boolean[] => {
      const game = position([library, "Divination"]);
      const wilds = spawn(game, "Evolving Wilds", A);
      const offered = game.legalActions(A).some((l: LegalAction) => l.kind === "activate-ability" && l.source === wilds);
      expect(offered).toBe(true);
      return [new HeuristicBotController(A, game.registry), new EvalBotController(A, game.registry)].map((bot) => {
        const action = bot.act(game.controllerView(A));
        return action.type === "activate-ability" && action.source === wilds;
      });
    };
    expect(cracks("Forest")).toEqual([true, true]);
    expect(cracks("Hill Giant")).toEqual([false, false]);
  });
});
