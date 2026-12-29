/**
 * A commander on its way back that we hold an answer for (`bot/held-answer.ts`):
 * the swing back is read without it while the mana for the answer is open. Kept
 * game CHU9L-1 turn 36 (2026-12-28): Felothar the Steadfast castable, Mystical
 * Dispute in hand, and every attack read as the end of us.
 */
import { describe, expect, it } from "vitest";

import { swingFrom } from "../bot/combat-math.js";
import type { Game } from "../game.js";
import { A, B, lands, spawn, table } from "./harness.js";

/** Bob's three walls (0/4, 0/4 and 0/8), harmless without Felothar, who waits
 * in the command zone on `mana` lands of his. */
const wallsAndFelothar = (mana: number, commander = "Felothar the Steadfast"): Game => {
  const { game } = table({ life: 40 });
  for (const wall of ["Wall of Denial", "Wall of Omens", "Wall of Frost"]) spawn(game, wall, B);
  lands(game, "Forest", mana, B);
  const id = game.debugSpawn(commander, B, "command");
  game.state.objects[id]!.isCommander = true;
  return game;
};

const swing = (game: Game): number => swingFrom(game.state, game.registry, A, B).damage;

describe("a commander's return we hold an answer for", () => {
  it("is counted with nothing in hand, and without him the walls are harmless", () => {
    expect(swing(wallsAndFelothar(6))).toBeGreaterThan(10);
    expect(swing(wallsAndFelothar(0))).toBe(0);
  });
  for (const [card, land, count] of [
    ["Counterspell", "Island", 2],
    ["Essence Scatter", "Island", 2],
    ["Beast Within", "Forest", 3],
    ["Swords to Plowshares", "Plains", 1],
    ["Mystic Snake", "Tropical Island", 4],
  ] as const) {
    it(`isn't with ${card} in hand and the mana open`, () => {
      const game = wallsAndFelothar(6);
      lands(game, land, count, A);
      game.debugSpawn(card, A, "hand");
      expect(swing(game)).toBe(0);
    });
    it(`is with ${card} and a land short`, () => {
      const game = wallsAndFelothar(6);
      const ours = lands(game, land, count, A);
      game.state.objects[ours[0]!]!.tapped = true;
      game.debugSpawn(card, A, "hand");
      expect(swing(game)).toBeGreaterThan(10);
    });
  }
  it("is with what can't stop a creature: Negate, Swan Song, a sorcery, 3 damage at a 5/5", () => {
    for (const [card, land] of [
      ["Negate", "Island"],
      ["Swan Song", "Island"],
      ["Vindicate", "Godless Shrine"],
      ["Lightning Bolt", "Mountain"],
    ] as const) {
      const game = wallsAndFelothar(6);
      lands(game, land, 4, A);
      game.debugSpawn(card, A, "hand");
      expect(swing(game), card).toBeGreaterThan(10);
    }
  });
  it("is with a counter he can pay for, and isn't when he can't", () => {
    for (const [his, stopped] of [
      [4, true],
      [8, false],
    ] as const) {
      const game = wallsAndFelothar(his);
      lands(game, "Island", 3, A);
      game.debugSpawn("Mystical Dispute", A, "hand");
      expect(swing(game) === 0, `${his} lands`).toBe(stopped);
    }
  });
});
