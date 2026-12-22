/**
 * A reanimation spell in hand is worth what it could bring back
 * (`bot/hand-worth.ts`'s `returnQuality`), so a search into the graveyard, or
 * a discard, has something to find a creature for.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { handCardQuality } from "../bot/hand-worth.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's first main phase on `lands` Swamps, `library` in hers. */
function board(lands: number, library: readonly string[] = []): Game {
  const game = Game.create({
    seed: 3,
    registry,
    decks: [A, B].map((player) => ({ player, cards: Array<string>(40).fill("Swamp") })),
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  for (let i = 0; i < lands; i += 1) game.debugSpawn("Swamp", A, "battlefield", { summoningSick: false });
  for (const name of library) game.debugSpawn(name, A, "library");
  return game;
}

describe("a reanimation spell in hand", () => {
  const worth = (graveyard: readonly string[], card = "Reanimate", owner = A): number => {
    const game = board(4);
    for (const name of graveyard) game.debugSpawn(name, owner, "graveyard");
    return handCardQuality(game.state, registry, A, game.debugSpawn(card, A, "library"), 4, 7);
  };

  it("is the least a card can be with nothing to bring back, and more the bigger the body", () => {
    expect(worth([])).toBe(0.5);
    expect(worth(["Lightning Bolt"])).toBe(0.5);
    expect(worth(["Grizzly Bears"])).toBeGreaterThan(1);
    expect(worth(["Grizzly Bears", "Griselbrand"])).toBeGreaterThan(worth(["Grizzly Bears"]) + 1);
  });

  it("counts only the graveyards it reaches", () => {
    expect(worth(["Griselbrand"], "Reanimate", B)).toBeGreaterThan(2);
    // "From your graveyard."
    expect(worth(["Griselbrand"], "Dread Return", B)).toBe(0.5);
  });
});

describe("Entomb", () => {
  it("finds v1 the biggest body that stays in a graveyard", () => {
    const game = board(3, ["Grizzly Bears", "Worldspine Wurm", "Griselbrand", "Gluttonous Zombie"]);
    const entomb = game.debugSpawn("Entomb", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: entomb, targets: [] });
    game.advanceUntil((s) => s.awaiting !== null);
    const action = new HeuristicBotController(A, registry).act(game.controllerView(A));
    expect(action.type === "choose-from-zone" ? action.chosen.map((id) => game.state.objects[id]!.cardName) : action.type).toEqual(["Griselbrand"]);
  });

  it("and Buried Alive the biggest three, which v2 takes all of", () => {
    const game = board(3, ["Griselbrand", "Gluttonous Zombie", "Sheoldred, Whispering One", "Worldspine Wurm", "Sun Titan", "Grizzly Bears", "Llanowar Elves"]);
    game.debugSpawn("Meren of Clan Nel Toth", A, "battlefield", { summoningSick: false });
    const buried = game.debugSpawn("Buried Alive", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card: buried, targets: [] });
    game.advanceUntil((s) => s.awaiting !== null);
    for (const bot of [new HeuristicBotController(A, registry), new EvalBotController(A, registry)]) {
      const action = bot.act(game.controllerView(A));
      const found = action.type === "choose-from-zone" ? action.chosen.map((id) => game.state.objects[id]!.cardName) : [action.type];
      expect(found.sort()).toEqual(["Griselbrand", "Sheoldred, Whispering One", "Sun Titan"]);
    }
  });

  const casts = (hand: readonly string[]): string[] => {
    const game = board(3, ["Griselbrand", "Grizzly Bears"]);
    for (const name of hand) game.debugSpawn(name, A, "hand");
    const bot = new EvalBotController(A, registry);
    const turn = game.state.turn.number;
    const out: string[] = [];
    for (let i = 0; i < 60 && game.state.turn.number === turn && out.length < 2; i += 1) {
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
  };

  it("is cast for the Reanimate beside it, and kept without one", () => {
    expect(casts(["Entomb", "Reanimate"])).toEqual(["Entomb", "Reanimate"]);
    expect(casts(["Entomb"])).toEqual([]);
  });
});
