import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { invalidateComputedCache } from "../characteristics.js";
import { bearsOnCombat } from "../combat/bears-on-combat.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// The user, 2026-12-19: the passing settings passed their declare-blockers
// window with Agent Phil Coulson untapped, whose counter was one more damage
// from an unblocked Monica Rambeau. `Game.canChangeCombat` is what a room
// asks before it passes that window for a player.

/** Alice's main phase, priority hers, with `mine` on her side (untapped, no
 * summoning sickness), `hand` in her hand and a Grizzly Bears on bob's. */
const board = (mine: readonly string[], hand: readonly string[] = []): Game => {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  game.state.zones.perPlayer[A].hand = [];
  for (const name of mine) game.debugSpawn(name, A, "battlefield", { summoningSick: false });
  for (const name of hand) game.debugSpawn(name, A, "hand");
  game.debugSpawn("Grizzly Bears", B, "battlefield", { summoningSick: false });
  invalidateComputedCache();
  return game;
};

describe("whether a player could change a combat", () => {
  it("counts a counter put on creatures, with no target named", () => {
    // "{T}: Put a +1/+1 counter on each other Hero you control."
    expect(board(["Agent Phil Coulson", "Monica Rambeau"]).canChangeCombat(A)).toBe(true);
  });

  it("counts a burn spell and a pump spell that could be cast", () => {
    expect(board(["Mountain"], ["Lightning Bolt"]).canChangeCombat(A)).toBe(true);
    expect(board(["Forest"], ["Giant Growth"]).canChangeCombat(A)).toBe(true);
  });

  it("counts a spell by a target it may take on the battlefield", () => {
    // An Aura has no effect of its own to read: it goes on a creature.
    expect(board(["Plains", "Plains"], ["Ward of Lights"]).canChangeCombat(A)).toBe(true);
  });

  it("doesn't count mana, cards or a land's search", () => {
    expect(board(["Forest"]).canChangeCombat(A)).toBe(false);
    expect(board(["Island"], ["Opt"]).canChangeCombat(A)).toBe(false);
    expect(board(["Island", "Island", "Island"], ["Divination"]).canChangeCombat(A)).toBe(false);
    // "{1}, {T}, Sacrifice: Search your library for a basic land card …", paid for by the Forest.
    const fetch = board(["Bountiful Landscape", "Forest"]);
    expect(fetch.isDeadForMana(A)).toBe(false);
    expect(fetch.canChangeCombat(A)).toBe(false);
  });

  it("doesn't count a spell there is no mana for, nor ask for a player without priority", () => {
    expect(board([], ["Lightning Bolt"]).canChangeCombat(A)).toBe(false);
    expect(board(["Mountain"], ["Lightning Bolt"]).canChangeCombat(B)).toBe(false);
  });

  it("reads an effect wherever it is nested", () => {
    const draw = { kind: "draw", amount: 1 };
    const pump = { kind: "modify-pt", power: 1, toughness: 1 };
    expect(bearsOnCombat(draw)).toBe(false);
    expect(bearsOnCombat({ kind: "sequence", effects: [draw, { kind: "may", effect: pump }] })).toBe(true);
    expect(bearsOnCombat(null)).toBe(false);
  });
});
