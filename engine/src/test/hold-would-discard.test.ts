import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** `discardedIfHeld`, asked from outside. */
class Asked extends HeuristicBotController {
  discarded(game: Game, card: ObjectId): boolean {
    return this.discardedIfHeld(game.state, card);
  }
}

// The holds (a removal spell for a better target, a clone for something to
// copy, an X spell for a bigger X) used to be off with any hand past seven:
// whoever's turn it was, whatever else could be played, and whichever card
// cleanup would have given up (the user, 2026-11-28). Now only when the held
// card is itself one cleanup would discard.
describe("whether a held spell would be discarded at cleanup", () => {
  /** Alice's first main phase, her hand the Rift and `others`. */
  const board = (others: readonly string[]): { game: Game; rift: ObjectId; bot: Asked } => {
    const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    game.state.zones.perPlayer[A].hand = [];
    const rift = game.debugSpawn("Cyclonic Rift", A, "hand");
    for (const name of others) game.debugSpawn(name, A, "hand");
    return { game, rift, bot: new Asked(A, registry) };
  };
  const bolts = Array<string>(7).fill("Lightning Bolt");

  it("at our end step, discards it when it is the hand's most expensive spell", () => {
    const { game, rift, bot } = board(bolts);
    game.state.turn.step = "end";
    expect(bot.discarded(game, rift)).toBe(true);
  });

  it("at our end step, keeps it when a costlier card goes instead", () => {
    const { game, rift, bot } = board(Array<string>(7).fill("Craw Wurm"));
    game.state.turn.step = "end";
    expect(bot.discarded(game, rift)).toBe(false);
  });

  it("never on another player's turn: only the active player discards (514.1)", () => {
    const { game, rift, bot } = board(bolts);
    game.state.turn.activePlayerIndex = game.state.turnOrder.indexOf(B);
    expect(bot.discarded(game, rift)).toBe(false);
  });

  it("counts the land drop still to come", () => {
    const { game, rift, bot } = board(["Island", ...bolts.slice(1)]);
    expect(bot.discarded(game, rift)).toBe(false);
  });

  it("never with no maximum hand size (Reliquary Tower)", () => {
    const { game, rift, bot } = board(bolts);
    game.state.turn.step = "end";
    game.debugSpawn("Reliquary Tower", A, "battlefield");
    expect(bot.discarded(game, rift)).toBe(false);
  });

  it("against a smaller maximum: an opponent's Gnat Miser makes seven cards one too many", () => {
    const { game, rift, bot } = board(bolts.slice(1));
    game.state.turn.step = "end";
    expect(bot.discarded(game, rift)).toBe(false);
    game.debugSpawn("Gnat Miser", B, "battlefield");
    expect(bot.discarded(game, rift)).toBe(true);
  });

  it("counts a spell the mana we have pays for", () => {
    // Sol Ring, not a land: cleanup's choice reads the lands out, and with
    // none the Rift is still the card it gives up.
    const { game, rift, bot } = board(bolts);
    game.debugSpawn("Sol Ring", A, "battlefield");
    expect(bot.discarded(game, rift)).toBe(false);
    game.state.turn.step = "end";
    expect(bot.discarded(game, rift)).toBe(true);
  });
});
