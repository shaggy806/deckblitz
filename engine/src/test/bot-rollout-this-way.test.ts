import { describe, expect, it } from "vitest";

import { simulateAction } from "../bot/simulate.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

// A simulation begun inside a resolution keeps what the resolution has done
// "this way" (`this-way.ts` reads it off the event log, which simulations
// otherwise drop): Tainted Pact, its first card turned down, digs on.
const A = asPlayerId("alice");
const B = asPlayerId("bob");
const registry = createDefaultRegistry();

describe("a rollout begun inside a resolution", () => {
  it("Tainted Pact turned down in a simulation goes on to the next card", () => {
    const game = Game.create({
      seed: 1,
      shuffle: false,
      startingPlayer: A,
      registry,
      rules: { skipFirstDraw: false, maxLandsPerTurn: 99, maxHandSize: 99 },
      decks: [
        { player: A, cards: Array(40).fill("Island") },
        { player: B, cards: Array(40).fill("Swamp") },
      ],
    });
    game.advanceUntil((s: GameState) => s.turn.number === 1 && s.turn.step === "precombat-main");
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Swamp", A, "battlefield");
    // Two different cards on top: the first offered, then (declined) the second.
    game.debugSpawn("Craw Wurm", A, "library");
    game.debugSpawn("Grizzly Bears", A, "library");
    const pact = game.debugSpawn("Tainted Pact", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: pact, targets: [] });
    game.advanceUntil((s: GameState) => s.awaiting?.kind === "choose-modes" || s.result.over);
    expect(game.state.awaiting?.kind).toBe("choose-modes");
    const exiled = game.state.zones.shared.exile.length;

    const after = simulateAction(game.state, registry, { type: "choose-modes", player: A, modes: [] }, "stack");
    expect(after).not.toBeNull();
    // It dug on: a second card exiled, and asked about.
    expect(after!.zones.shared.exile.length).toBeGreaterThan(exiled);
  });
});
