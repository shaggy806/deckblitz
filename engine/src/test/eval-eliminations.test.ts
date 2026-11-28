import { describe, expect, it } from "vitest";

import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");
const C = asPlayerId("carol");
const D = asPlayerId("dave");

// A kill of the weakest opponent (`scoreOutcome`, `EvalOutcome.fallen`): a
// kept game (25ATN, 2026-11-28), where the line that finished Breya scored
// below the one that left her on 2 life — gone, she raised the average of
// the opponents left.
describe("an opponent put out this turn", () => {
  const table = (): Game => {
    const game = Game.create({ seed: 3, registry, decks: [A, B, C, D].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })) });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    game.state.turn.number += 32;
    // Bob and Dave well ahead, Carol on almost nothing.
    for (const player of [B, D]) {
      for (let i = 0; i < 6; i += 1) game.debugSpawn("Craw Wurm", player, "battlefield", { summoningSick: false });
    }
    game.state.players[C].life = 2;
    return game;
  };

  it("scores her gone above her left on 2 life", () => {
    const alive = table();
    const killed = table();
    killed.state.players[C].hasLost = true;
    killed.state.players[C].lostOnTurn = killed.state.turn.number;
    const left = evaluateState(alive.state, registry, A, DEFAULT_WEIGHTS);
    const gone = evaluateState(killed.state, registry, A, DEFAULT_WEIGHTS);
    expect(gone).toBeGreaterThan(left);
  });
});
