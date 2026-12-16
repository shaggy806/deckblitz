/**
 * Mana that counts something, read off the board (`bot/live-mana.ts`).
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { playerFeatures } from "../bot/features.js";
import { liveMana } from "../bot/live-mana.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

function board(): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  return game;
}

const out = (game: Game, name: string, player = A): ObjectId => game.debugSpawn(name, player, "battlefield", { summoningSick: false });
const makes = (game: Game, id: ObjectId): number | null => liveMana(game.state, registry, id, registry.get(game.state.objects[id]!.cardName));
const rocks = (game: Game): number => playerFeatures(game.state, registry, A, true, 8).nonlandMana;

describe("mana that counts something", () => {
  it("is the Chalice's counters, and nothing at none", () => {
    const game = board();
    const chalice = out(game, "Everflowing Chalice");
    expect(makes(game, chalice)).toBe(0);
    expect(playerFeatures(game.state, registry, A, true, 8).otherPermanents).toBe(0);
    game.state.objects[chalice]!.counters = { charge: 2 };
    expect(makes(game, chalice)).toBe(2);
    expect(playerFeatures(game.state, registry, A, true, 8).otherPermanents).toBe(1);
  });

  it("is the Elves on the battlefield for Priest of Titania, and our creatures for Gaea's Cradle", () => {
    const game = board();
    const priest = out(game, "Priest of Titania");
    expect(makes(game, priest)).toBe(1);
    for (let i = 0; i < 3; i += 1) out(game, "Llanowar Elves");
    expect(makes(game, priest)).toBe(4);
    const before = rocks(game);
    out(game, "Gaea's Cradle");
    // Four creatures: a land, and three mana past it.
    expect(rocks(game)).toBe(before + 3);
  });

  it("is left to the card's text where it counts nothing this reads", () => {
    const game = board();
    expect(makes(game, out(game, "Sol Ring"))).toBeNull();
    expect(makes(game, out(game, "Llanowar Elves"))).toBeNull();
  });

  it("counts the second mana of a land that taps for two", () => {
    const game = board();
    const before = rocks(game);
    out(game, "Ancient Tomb");
    expect(rocks(game)).toBe(before + 1);
    out(game, "Forest");
    expect(rocks(game)).toBe(before + 1);
  });
});

describe("a bot with Everflowing Chalice", () => {
  const answer = (lands: number) => {
    const game = board();
    for (let i = 0; i < lands; i += 1) out(game, "Forest");
    game.debugSpawn("Everflowing Chalice", A, "hand");
    return new EvalBotController(A, registry).act(game.controllerView(A));
  };

  it("keeps it on one land, and kicks it on two and on four", () => {
    expect(answer(1).type).toBe("pass-priority");
    expect(answer(2)).toMatchObject({ type: "cast-spell", kicked: true, kickCount: 1 });
    expect(answer(4)).toMatchObject({ type: "cast-spell", kicked: true, kickCount: 2 });
  });
});
