/**
 * A state trigger looked for after any card goes into or out of a hand (rule
 * 603.8: it triggers as soon as its state is true, mid-resolution too) —
 * Veiled Crocodile's "when a player has no cards in hand", between Wheel of
 * Fortune's discard and its draws.
 */
import { describe, expect, it } from "vitest";
import { A, B, cast, hand, lands, pt, spawn, table, toHand, types } from "./harness.js";

describe("Veiled Crocodile", () => {
  it("triggers while a Wheel of Fortune empties the hands, though they're full again once it resolves", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    const croc = spawn(game, "Veiled Crocodile", B);
    cast(game, toHand(game, "Wheel of Fortune"));
    expect(hand(game, A).length).toBe(7);
    expect(hand(game, B).length).toBe(7);
    expect(types(game, croc)).toEqual(["creature"]);
    expect(pt(game, croc)).toEqual({ power: 4, toughness: 4 });
  });

  it("doesn't trigger while every player has a card in hand", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const croc = spawn(game, "Veiled Crocodile", B);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(hand(game, A).length).toBeGreaterThan(0);
    expect(types(game, croc)).toEqual(["enchantment"]);
  });

  it("triggers once, and not again once it's a creature", () => {
    const { game } = table({ openingHandSize: 0 });
    lands(game, "Forest", 2);
    const croc = spawn(game, "Veiled Crocodile", B);
    // Bob's hand is empty: the next look for state triggers finds it.
    cast(game, toHand(game, "Grizzly Bears"));
    expect(hand(game, B).length).toBe(0);
    expect(types(game, croc)).toEqual(["creature"]);
    expect(pt(game, croc)).toEqual({ power: 4, toughness: 4 });
    expect(game.state.zones.shared.stack.length).toBe(0);
    expect(game.state.pendingTriggers.length).toBe(0);
  });
});
