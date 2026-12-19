import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { EvalBotController } from "../bot/eval-bot.js";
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

  // The same hunt, another pod: Avengers Quinjet crewed in answer to Druid of
  // Purification being cast in the attacker's main phase. The Druid's trigger
  // took the Quinjet, and the crew stayed tapped through the attack.
  it("is a crew on another player's turn before the attack is declared", () => {
    const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
    game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === B && s.priority.holder === A && s.turn.step === "precombat-main");
    for (let i = 0; i < 2; i += 1) game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
    const chariot = game.debugSpawn("Esika's Chariot", A, "battlefield", { summoningSick: false });
    const bot = new Asked(A, registry);
    expect(bot.forNothing(game.state, chariot)).toBe(true);
    // With the attack declared it is a blocker to have.
    const declared: GameState = { ...game.state, turn: { ...game.state.turn, step: "declare-attackers" } };
    expect(bot.forNothing(declared, chariot)).toBe(false);
  });

  it("isn't an ability that is no crew", () => {
    const { game } = board();
    const elves = game.debugSpawn("Llanowar Elves", A, "battlefield", { summoningSick: false });
    expect(new Asked(A, registry).kind(game.state, elves)).toBeNull();
    expect(new Asked(A, registry).forNothing(game.state, elves)).toBe(false);
  });
});

// The same hunt, another pod: Avengers Quinjet crewed in the attacker's first
// main phase with the two best blockers, the engine's pick (the creatures
// that came this turn, then the oldest), and the seat died by a point.
describe("the creatures a crew taps", () => {
  type Picker = { crewPick(state: GameState, offer: unknown): ObjectId[] | null };
  const setUp = (active: PlayerId): { game: Game; picked: () => string[] } => {
    const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
    game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === active && s.priority.holder === A && s.turn.step === "precombat-main");
    // A 1/1, a 2/2, a 4/4 that came this turn and a 6/4: crew 3.
    game.debugSpawn("Llanowar Elves", A, "battlefield", { summoningSick: false });
    game.debugSpawn("Grizzly Bears", A, "battlefield", { summoningSick: false });
    game.debugSpawn("Rumbling Baloth", A, "battlefield", { summoningSick: true });
    game.debugSpawn("Craw Wurm", A, "battlefield", { summoningSick: false });
    const quinjet = game.debugSpawn("Avengers Quinjet", A, "battlefield", { summoningSick: false });
    const picked = (): string[] => {
      const offer = game.legalActions(A).find((a) => a.kind === "activate-ability" && a.source === quinjet);
      if (offer === undefined || offer.kind !== "activate-ability" || offer.tapCost === undefined) throw new Error("no crew on offer");
      const bot = new EvalBotController(A, registry) as unknown as Picker;
      return (bot.crewPick(game.state, offer.tapCost) ?? []).map((id) => game.state.objects[id]?.cardName ?? "?").sort();
    };
    return { game, picked };
  };

  it("on another player's turn are the ones whose blocks are worth least", () => {
    // The Elves and the Bears are 2 and 4 of size for 3 power; the Baloth alone
    // is 8. The engine's own pick is the Baloth, the one that came this turn.
    expect(setUp(B).picked()).toEqual(["Grizzly Bears", "Llanowar Elves"]);
  });

  it("on our own turn are the ones that can't attack before the ones that can", () => {
    // The Elves and the Bears could attack, which doubles them: 12 against 8.
    expect(setUp(A).picked()).toEqual(["Rumbling Baloth"]);
  });
});
