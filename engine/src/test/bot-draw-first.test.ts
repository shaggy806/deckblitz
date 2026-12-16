/**
 * A turn's plan draws before it spends the rest of its mana
 * (`EvalBotController.planLines`, "The draw first").
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** The spells Alice casts this turn on `lands` Islands and Swamps, in order. */
function casts(lands: number, hand: readonly string[]): string[] {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  for (let i = 0; i < lands; i += 1) game.debugSpawn(i % 2 === 0 ? "Island" : "Swamp", A, "battlefield", { summoningSick: false });
  for (const name of hand) game.debugSpawn(name, A, "hand");
  game.debugSpawn("Hill Giant", B, "battlefield", { summoningSick: false });
  const bot = new EvalBotController(A, registry);
  const turn = game.state.turn.number;
  const out: string[] = [];
  for (let i = 0; i < 80 && game.state.turn.number === turn && !game.state.result.over; i += 1) {
    const asked = game.state.awaiting?.player ?? game.state.priority.holder;
    if (asked !== A) {
      game.advanceUntil((s) => s.turn.number !== turn || (s.awaiting?.player ?? s.priority.holder) === A);
      continue;
    }
    const action = bot.act(game.controllerView(A));
    if (action.type === "cast-spell") out.push(game.state.objects[action.card]!.cardName);
    game.dispatch(action);
  }
  return out;
}

describe("the turn's draw", () => {
  it("goes before the creature there is mana for as well", () => {
    expect(casts(8, ["Divination", "Air Elemental"])).toEqual(["Divination", "Air Elemental"]);
  });

  it("goes before it from a creature that draws as it enters", () => {
    expect(casts(9, ["Air Elemental", "Phyrexian Rager"])).toEqual(["Phyrexian Rager", "Air Elemental"]);
  });

  it("waits when there is mana for one of them", () => {
    expect(casts(5, ["Divination", "Air Elemental"])).toEqual(["Air Elemental"]);
  });
});
