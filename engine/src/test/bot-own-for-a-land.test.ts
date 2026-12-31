import { describe, expect, it } from "vitest";

import { sellsOursForALand } from "../bot/own-for-a-land.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, cast, lands, ref, spawn, table, toHand } from "./harness.js";

/**
 * Path to Exile on a 1/1 token of its own with four Plains in hand, Erode on
 * the Weftstalker Ardent it had just cast: two cards for a tapped land, which
 * the evaluation prices above a small creature early on (kept games DF6RY-1
 * turn 14 and MXAKN-1 turn 6, 2026-12-28).
 */
const main = (): Game => {
  const { game } = table({ players: 4, life: 40, deck: "Plains", openingHandSize: 0 });
  for (const id of [...game.state.zones.perPlayer[A].hand]) game.debugMove(id, "library");
  return game;
};

describe("a removal spell that gives its target's controller a land", () => {
  for (const spell of ["Path to Exile", "Erode"]) {
    it(`isn't ${spell} on a creature of our own`, () => {
      // Three lands, and a hand that wants a fourth and a fifth.
      const game = main();
      lands(game, "Plains", 3);
      game.state.objects[spawn(game, "Soldier Token")]!.isToken = true;
      for (const name of [spell, "Craw Wurm", "Serra Angel"]) toHand(game, name);
      const bot = new EvalBotController(A, game.registry, { maxSimulations: 60 });
      for (let i = 0; i < 40; i += 1) {
        game.advanceUntil((s) => s.awaiting?.player === A || (s.awaiting === null && s.priority.holder === A) || s.turn.number > 1);
        if (game.state.turn.number > 1) break;
        const action = bot.act(game.controllerView(A));
        expect(action.type === "cast-spell" ? game.state.objects[action.card]?.cardName : action.type).not.toBe(spell);
        game.dispatch(action);
      }
    });
  }

  it("may be on one that is lost to us all the same", () => {
    const game = main();
    const asks = (name: string, id: ObjectId): boolean => sellsOursForALand(game.state, game.registry, A, name, id);
    const bears = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    expect(asks("Path to Exile", bears)).toBe(true);
    expect(asks("Assassin's Trophy", bears)).toBe(true);
    expect(asks("Path to Exile", theirs)).toBe(false);
    expect(asks("Swords to Plowshares", bears)).toBe(false);
    // Destroyed, a creature with something to do as it dies is worth the asking.
    const servant = spawn(game, "Doomed Traveler");
    expect(asks("Erode", servant)).toBe(false);
    expect(asks("Path to Exile", servant)).toBe(true);
    // An opponent's spell on the stack at it.
    lands(game, "Mountain", 1, B);
    const bolt = toHand(game, "Lightning Bolt", B);
    game.advanceUntil((s) => s.priority.holder === B && s.awaiting === null);
    cast(game, bolt, { player: B, targets: [ref(bears)], settle: false });
    expect(asks("Path to Exile", bears)).toBe(false);
  });
});
