/**
 * "Players can't cycle cards" — the `activate` prohibition's `only:
 * "cycling"`, with `anyZone` (a card is cycled from a hand): no cycling
 * ability may be activated, typecycling included (rule 702.29f: "Any effect
 * that stops players from cycling cards will stop players from activating
 * cards' typecycling abilities"), while every other ability still may be.
 * Stabilizer is the proving card.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, lands, spawn, table, toHand, zone } from "./harness.js";

const cyclingOffers = (game: Game, card: ObjectId): number =>
  game
    .legalActions(A)
    .filter((a) => (a.kind === "cycle" && a.card === card) || (a.kind === "activate-ability" && a.source === card)).length;

describe("Stabilizer", () => {
  it("stops cycling for every player, its controller's opponents too", () => {
    const { game } = table();
    lands(game, "Island", 3);
    const sandbar = toHand(game, "Lonely Sandbar");
    expect(cyclingOffers(game, sandbar)).toBeGreaterThan(0);
    spawn(game, "Stabilizer", B);
    expect(cyclingOffers(game, sandbar)).toBe(0);
    expect(() => game.dispatch({ type: "cycle", player: A, card: sandbar })).toThrow(/can't activate/);
    expect(zone(game, sandbar)).toBe("hand");
  });

  it("stops a cycling ability with a cost other than mana", () => {
    const { game } = table();
    spawn(game, "Stabilizer");
    const wraith = toHand(game, "Street Wraith");
    expect(cyclingOffers(game, wraith)).toBe(0);
  });

  it("stops typecycling (rule 702.29f)", () => {
    const { game } = table();
    lands(game, "Plains", 3);
    const barrens = toHand(game, "Ash Barrens");
    expect(cyclingOffers(game, barrens)).toBeGreaterThan(0);
    spawn(game, "Stabilizer");
    expect(cyclingOffers(game, barrens)).toBe(0);
  });

  it("leaves other activated abilities alone", () => {
    const { game } = table();
    spawn(game, "Stabilizer");
    const sorcerer = spawn(game, "Prodigal Sorcerer");
    expect(game.legalActions(A).some((a) => a.kind === "activate-ability" && a.source === sorcerer)).toBe(true);
  });
});
