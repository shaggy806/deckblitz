/**
 * Stromgald Spy: "you may have defending player play with their hand
 * revealed for as long as this creature remains on the battlefield. If you
 * do, this creature assigns no combat damage this turn" — `player-effect`'s
 * `handRevealed` naming a player (`{ defendingPlayerOf: "source" }`), lasting
 * `"while-source"` (rule 611.2b).
 */
import { describe, expect, it } from "vitest";

import { viewFor } from "../view.js";
import { A, B, attack, destroy, life, nextTurn, pickModes, registryOf, spawn, table, toHand } from "./harness.js";

describe("Stromgald Spy", () => {
  it("reveals the defending player's hand while it remains, and deals no combat damage", () => {
    const { game, a } = table();
    const spy = spawn(game, "Stromgald Spy");
    const secret = toHand(game, "Lightning Bolt", B);
    expect(viewFor(game.state, registryOf(game), A).objects[secret]).toBeUndefined();
    pickModes(a, 0);
    attack(game, a, [spy]);
    expect(life(game, B)).toBe(20);
    expect(viewFor(game.state, registryOf(game), A).objects[secret]).toBeDefined();
    // Past this turn it still lasts, while the Spy remains.
    nextTurn(game);
    expect(viewFor(game.state, registryOf(game), A).objects[secret]).toBeDefined();
    destroy(game, spy);
    expect(viewFor(game.state, registryOf(game), A).objects[secret]).toBeUndefined();
  });

  it("keeps its combat damage and reveals nothing when you decline", () => {
    const { game, a } = table();
    const spy = spawn(game, "Stromgald Spy");
    const secret = toHand(game, "Lightning Bolt", B);
    pickModes(a);
    attack(game, a, [spy]);
    expect(life(game, B)).toBe(18);
    expect(viewFor(game.state, registryOf(game), A).objects[secret]).toBeUndefined();
  });
});
