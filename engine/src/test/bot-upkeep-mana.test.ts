/**
 * A bot's own turn's mana isn't spent in its upkeep over an opponent's
 * Vehicle being crewed (`holdsManaForMain`), as it isn't over their untargeted
 * trigger (the gate's Fountainport Fish scenario).
 */

import { expect, it } from "vitest";

import { candidateActions } from "../bot/candidates.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { createDefaultRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

it("keeps the mana for the main phase while an opponent crews", () => {
  const game = Game.create({ seed: 3, registry, decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Forest") })) });
  game.advanceUntil((s) => s.turn.number > 2 && s.turnOrder[s.turn.activePlayerIndex] === A && s.turn.step === "upkeep" && s.priority.holder === A);
  game.state.zones.perPlayer[A].hand = [];
  const on = (name: string, player: typeof A) => game.debugSpawn(name, player, "battlefield", { summoningSick: false });
  for (let i = 0; i < 3; i += 1) on("Plains", A);
  const fountainport = on("Fountainport", A);
  game.debugSpawn("Hero of Bladehold", A, "hand");
  const copter = on("Smuggler's Copter", B);
  on("Grizzly Bears", B);
  game.dispatch({ type: "pass-priority", player: A });
  const crew = game.legalActions(B).find((offer) => offer.kind === "activate-ability" && offer.source === copter);
  game.dispatch(candidateActions(crew!, B)[0]!);
  game.dispatch({ type: "pass-priority", player: B });
  expect([game.state.turn.step, game.state.priority.holder, game.state.zones.shared.stack.length]).toEqual(["upkeep", A, 1]);
  const action = new EvalBotController(A, registry).act(game.controllerView(A));
  expect(action.type === "activate-ability" && action.source === fountainport).toBe(false);
});
