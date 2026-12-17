import { describe, expect, it } from "vitest";
import { HeuristicBotController } from "../controller.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import { createDefaultRegistry } from "../cards.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const registry = createDefaultRegistry();

/** Ad Nauseam with five Swamps and a library of two-drops and lands. */
function board(Bot: "v1" | "v2", life: number, card = "Ad Nauseam", lands = 5): Game {
  const seat = (p: typeof A) => (Bot === "v1" ? new HeuristicBotController(p, registry) : new EvalBotController(p, registry));
  const list = [...Array.from({ length: 30 }, () => "Grizzly Bears"), ...Array.from({ length: 30 }, () => "Swamp")];
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: list })),
    controllers: { [A]: seat(A), [B]: seat(B) },
  });
  const state = game.state;
  state.turn.step = "precombat-main";
  state.priority = { ...state.priority, active: true, holder: A, passed: [] };
  state.players[A]!.life = life;
  for (let i = 0; i < lands; i += 1) game.debugSpawn(card === "Ad Nauseam" ? "Swamp" : "Mountain", A, "battlefield");
  game.debugSpawn(card, A, "hand");
  return game;
}

describe("a process repeated for a price", () => {
  it("Ad Nauseam is cast, and goes on for a hand of cards", () => {
    const game = board("v2", 40);
    // Held for an opponent's turn, so the hand it fills is ours to play from.
    game.advanceUntil((s) => s.turn.number > 2);
    expect(game.state.zones.perPlayer[A]!.graveyard.some((id) => game.state.objects[id]?.cardName === "Ad Nauseam")).toBe(true);
    expect(game.state.zones.perPlayer[A]!.hand.length).toBeGreaterThanOrEqual(10);
    expect(game.state.zones.perPlayer[A]!.hand.length).toBeLessThanOrEqual(13);
    expect(game.state.players[A]!.life).toBeGreaterThanOrEqual(20);
  });

  it("Ad Nauseam stops while there is life to live on", () => {
    const game = board("v1", 13);
    game.advanceUntil((s) => s.turn.number > 2);
    expect(game.state.players[A]!.life).toBeGreaterThanOrEqual(10);
  });

  it("stops Dance with Calamity short of its thirteen, and casts what it exiled", () => {
    const game = board("v2", 40, "Dance with Calamity", 8);
    game.advanceUntil((s) => s.turn.number > 1);
    const bears = game.state.zones.shared.battlefield.filter(
      (id) => game.state.objects[id]?.controller === A && game.state.objects[id]?.cardName === "Grizzly Bears",
    );
    // Two a Bears, going on at ten and stopping at twelve.
    expect(bears.length).toBeGreaterThanOrEqual(5);
    expect(bears.length).toBeLessThanOrEqual(6);
  });
});
