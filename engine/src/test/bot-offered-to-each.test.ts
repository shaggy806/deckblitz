/**
 * A question the engine asks each player with a mode that does nothing yet
 * ("its controller may draw a card": Edric, Spymaster of Trest): v1 reads what
 * a yes does off the card.
 */

import { expect, it } from "vitest";

import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

function table(): Game {
  const game = Game.create({ seed: 4, registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })) });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  return game;
}

it("takes the card Edric offers its attacker", () => {
  const game = table();
  game.debugSpawn("Edric, Spymaster of Trest", A, "battlefield", { summoningSick: false });
  game.debugSpawn("Serra Angel", A, "battlefield", { summoningSick: false });
  const bots = { [A]: new HeuristicBotController(A, registry), [B]: new HeuristicBotController(B, registry) };
  const turn = game.state.turn.number;
  let taken = 0;
  for (let i = 0; i < 120 && game.state.turn.number === turn; i += 1) {
    const asked = game.state.awaiting?.player ?? game.state.priority.holder;
    if (asked === null) break;
    const action = bots[asked]!.act(game.controllerView(asked));
    if (action.type === "choose-modes" && action.modes.length > 0) taken += 1;
    game.dispatch(action);
  }
  expect(taken).toBeGreaterThan(0);
  expect(game.state.zones.perPlayer[A].hand.length).toBeGreaterThan(0);
});

it("wakes Arixmethes a counter at a time", () => {
  const game = table();
  for (let i = 0; i < 3; i += 1) game.debugSpawn("Forest", A, "battlefield", { summoningSick: false });
  const island = game.debugSpawn("Arixmethes, Slumbering Isle", A, "battlefield", { summoningSick: false });
  game.state.objects[island]!.counters = { slumber: 5 };
  const bears = game.debugSpawn("Grizzly Bears", A, "hand");
  game.dispatch({ type: "cast-spell", player: A, card: bears, targets: [] });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
  const action = new HeuristicBotController(A, registry).act(game.controllerView(A));
  expect(action.type === "choose-modes" ? action.modes : action.type).toEqual([0]);
});
