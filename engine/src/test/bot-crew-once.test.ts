import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

// A random-deck hunt, 2026-12-19: in the attacker's first main phase a seat
// crewed Esika's Chariot five times, tapped nine of its twelve creatures and
// died to the attack they would have blocked. A crewed Vehicle is a creature
// until the turn ends (rule 702.122a): a second crew does nothing.
class Asked extends HeuristicBotController {
  forNothing(state: GameState, source: ObjectId): boolean {
    return this.crewsForNothing(state, source, 0);
  }
  kind(state: GameState, source: ObjectId, index = 0): string | null {
    return this.crewOrSaddle(state, source, index);
  }
}

const board = (): { game: Game; chariot: ObjectId } => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (let i = 0; i < 6; i += 1) game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
  const chariot = game.debugSpawn("Esika's Chariot", A, "battlefield", { summoningSick: false });
  return { game, chariot };
};
const crew = (game: Game, chariot: ObjectId): void => {
  const offer = game.legalActions(A).find((a) => a.kind === "activate-ability" && a.source === chariot);
  if (offer === undefined || offer.kind !== "activate-ability") throw new Error("no crew on offer");
  game.dispatch({ type: "activate-ability", player: A, source: chariot, abilityIndex: offer.abilityIndex, targets: [] });
};

describe("a crew that does nothing", () => {
  it("is the crew of a Vehicle already crewed, and one with a crew of it waiting on the stack", () => {
    const { game, chariot } = board();
    const bot = new Asked(A, registry);
    expect(bot.kind(game.state, chariot)).toBe("crew");
    expect(bot.forNothing(game.state, chariot)).toBe(false);
    crew(game, chariot);
    expect(game.state.zones.shared.stack.length).toBe(1);
    expect(bot.forNothing(game.state, chariot)).toBe(true);
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.priority.holder === A);
    expect(bot.forNothing(game.state, chariot)).toBe(true);
  });

  it("isn't an ability that is no crew", () => {
    const { game } = board();
    const elves = game.debugSpawn("Llanowar Elves", A, "battlefield", { summoningSick: false });
    expect(new Asked(A, registry).kind(game.state, elves)).toBeNull();
    expect(new Asked(A, registry).forNothing(game.state, elves)).toBe(false);
  });
});
