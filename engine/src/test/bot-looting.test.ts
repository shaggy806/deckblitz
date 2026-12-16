/**
 * A spell that discards as much as it draws is worth, in hand, less than an
 * average card and more than a land past the ones we want (`hand-worth.ts`'
 * `LOOTS`): cast with lands to throw away, held with nothing to (the gate's
 * "holds Faithless Looting with nothing to discard for").
 */

import { expect, it } from "vitest";

import { handCardQuality } from "../bot/hand-worth.js";
import { cardFlowGain } from "../card-flow.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

it("prices a looting spell between a surplus land and an average card", () => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Island") })) });
  for (let i = 0; i < 8; i += 1) game.debugSpawn(i % 2 === 0 ? "Island" : "Mountain", A, "battlefield");
  const quality = (name: string): number => handCardQuality(game.state, registry, A, game.debugSpawn(name, A, "library"), 8, 7);
  for (const name of ["Faithless Looting", "Careful Study", "Frantic Search"]) {
    expect(quality(name)).toBeGreaterThan(quality("Island"));
    expect(quality(name)).toBeLessThan(1);
  }
});

it("still isn't a cantrip to cast for itself", () => {
  expect(cardFlowGain(registry.get("Careful Study").effect, registry)).toBeNull();
  expect(cardFlowGain(registry.get("Careful Study").effect, registry, 0, 0)).toBe(0);
});
