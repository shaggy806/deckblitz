/**
 * "{3}: The next time this creature would deal damage to you this turn,
 * prevent that damage. Any player may activate this ability." (Mercenaries):
 * a `replacement-effect` shield (`next`, `fromObject: "source"`, `to:
 * "you"`), "you" the activating player, who controls the ability (rule
 * 113.8).
 */
import { describe, expect, it } from "vitest";

import { A, B, activate, attack, lands, life, nextTurn, spawn, table } from "./harness.js";

describe("Mercenaries", () => {
  it("protects the opponent who activated it from its next damage this turn only", () => {
    const { game, a } = table();
    const mercenaries = spawn(game, "Mercenaries");
    nextTurn(game);
    nextTurn(game);
    lands(game, "Plains", 3, B);
    game.dispatch({ type: "pass-priority", player: A });
    activate(game, mercenaries, 0, { player: B });
    attack(game, a, [mercenaries]);
    expect(life(game, B)).toBe(20);

    nextTurn(game);
    nextTurn(game);
    attack(game, a, [mercenaries]);
    expect(life(game, B)).toBe(17);
  });

  it("protects only the player who activated it", () => {
    const { game, a } = table();
    const mercenaries = spawn(game, "Mercenaries");
    nextTurn(game);
    nextTurn(game);
    lands(game, "Plains", 3);
    activate(game, mercenaries, 0);
    attack(game, a, [mercenaries]);
    expect(life(game, B)).toBe(17);
    expect(life(game, A)).toBe(20);
  });
});
