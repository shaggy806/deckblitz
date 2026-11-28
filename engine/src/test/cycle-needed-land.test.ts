import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** `cyclesNeededLand`, asked from outside. */
class Asked extends HeuristicBotController {
  needed(state: GameState, offer: LegalAction): boolean {
    return this.cyclesNeededLand(state, offer);
  }
}

// A land cycled while the deck is short of lands (a kept game, 25ATN,
// 2026-11-28: Contaminated Landscape cycled on three lands, the seat's only
// way to a second white source). The live position is the check that it
// changed the bot's choice; this pins the rule.
describe("cycling a land the deck still needs", () => {
  const board = (landsOut: number): { game: Game; offer: LegalAction; bot: Asked } => {
    const game = Game.create({ seed: 3, registry, decks: [A, B].map((player: PlayerId) => ({ player, cards: Array<string>(40).fill("Wastes") })) });
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    game.state.zones.perPlayer[A].hand = [];
    for (let i = 0; i < landsOut; i += 1) game.debugSpawn("Swamp", A, "battlefield", { summoningSick: false });
    const card = game.debugSpawn("Contaminated Landscape", A, "hand");
    game.debugSpawn("Kher Keep", A, "hand");
    const offer: LegalAction = { kind: "cycle", card, cardName: "Contaminated Landscape", cost: "{W}{U}{B}" } as LegalAction;
    return { game, offer, bot: new Asked(A, registry) };
  };

  it("holds it on three lands with one more in hand", () => {
    const { game, offer, bot } = board(3);
    expect(bot.needed(game.state, offer)).toBe(true);
  });

  it("lets it go once the lands out and in hand reach seven", () => {
    const { game, offer, bot } = board(6);
    expect(bot.needed(game.state, offer)).toBe(false);
  });

  it("never holds a spell's cycling", () => {
    const { game, bot } = board(3);
    const card = game.debugSpawn("Lightning Bolt", A, "hand");
    expect(bot.needed(game.state, { kind: "cycle", card, cardName: "Lightning Bolt", cost: "{2}" } as LegalAction)).toBe(false);
  });
});
