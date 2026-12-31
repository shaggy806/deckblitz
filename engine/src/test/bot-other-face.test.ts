/**
 * A commander with two castable faces, its deck built for one of them
 * (`HeuristicBotController.holdsForOtherFace`), and what tells the bots which:
 * a permanent that puts a card into play each turn read as an engine
 * (`bot/features.ts`, `recoverRate`).
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { engineScore } from "../bot/features.js";
import { LightActingController } from "../bot/simulate.js";
import type { PlayerController } from "../controller.js";
import { createDefaultRegistry } from "../cards.js";
import type { CardRegistry } from "../cards.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { PlayerId } from "../primitives.js";
import { COMMANDER_RULES } from "../state.js";

const registry = createDefaultRegistry();
const A = asPlayerId("alice");
const B = asPlayerId("bob");

/** Alice's main phase in `round`, `commander` in her command zone and `lands` untapped, her hand empty. */
function table(commander: string, lands: number, round = 3): Game {
  const game = Game.create({
    seed: 7,
    registry,
    rules: COMMANDER_RULES,
    decks: [
      { player: A, cards: Array<string>(99).fill("Serra Angel"), commanders: [commander] },
      { player: B, cards: Array<string>(99).fill("Wastes"), commanders: [] },
    ],
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  for (const player of [A, B]) game.state.zones.perPlayer[player].hand = [];
  for (let i = 0; i < lands; i += 1) game.debugSpawn("Command Tower", A);
  game.state.turn.round = round;
  return game;
}

type Bot = new (player: PlayerId, registry: CardRegistry) => PlayerController;
const BOTS: readonly (readonly [string, Bot])[] = [["the live bot", EvalBotController], ["the quick bot", LightActingController]];

/** The name of what `bot` casts first, or what else it does. */
function casts(game: Game, Bot: Bot): string {
  const action = new Bot(A, registry).act(game.controllerView(A));
  if (action.type !== "cast-spell") return action.type;
  return registry.get(game.state.objects[action.card]!.cardName).faces?.[action.face ?? 0] ?? game.state.objects[action.card]!.cardName;
}

describe("a commander's lesser face", () => {
  it.each(BOTS)("isn't cast where its deck is for the other (%s)", (_name, Bot) => {
    // Esika, a 1/4 for three, was cast as soon as she could be, and was in
    // the way of The Prismatic Bridge from then on.
    expect(casts(table("Esika, God of the Tree", 3), Bot)).toBe("pass-priority");
    expect(casts(table("Esika, God of the Tree", 5), Bot)).toBe("The Prismatic Bridge");
  });

  it.each(BOTS)("is cast after all late in a game without the mana for it (%s)", (_name, Bot) => {
    expect(casts(table("Esika, God of the Tree", 3, 12), Bot)).toBe("Esika, God of the Tree");
  });

  it.each(BOTS)("is cast where it is the better one (%s)", (_name, Bot) => {
    expect(casts(table("Tergrid, God of Fright", 5), Bot)).toBe("Tergrid, God of Fright");
  });
});

describe("a card into play each turn", () => {
  const score = (name: string, graveyard: readonly string[]): { readonly worth: number; readonly engine: number } => {
    const game = table("Tergrid, God of Fright", 6, 6);
    for (const card of graveyard) game.debugSpawn(card, A, "graveyard");
    const before = evaluateState(game.state, registry, A, DEFAULT_WEIGHTS);
    const id = game.debugSpawn(name, A, "battlefield", { summoningSick: false });
    return { worth: evaluateState(game.state, registry, A, DEFAULT_WEIGHTS) - before, engine: engineScore(game.state, registry, id) };
  };

  it("is an engine, and more of one than a card drawn", () => {
    const arena = score("Phyrexian Arena", []).engine;
    for (const name of ["The Prismatic Bridge", "Sheoldred, Whispering One", "Debtors' Knell"]) expect(score(name, ["Craterhoof Behemoth"]).engine, name).toBeGreaterThan(arena);
    expect(score("Oversold Cemetery", ["Craterhoof Behemoth"]).engine).toBe(arena);
  });

  it("counts for a creature that does it, while there is a card to bring back", () => {
    // Read as her body alone: a 6/6 with nothing to say.
    const { worth } = score("Sheoldred, Whispering One", ["Craterhoof Behemoth"]);
    expect(worth).toBeGreaterThan(score("Sheoldred, Whispering One", []).worth + 5);
  });

  it("isn't counted for a card that does it from the graveyard, nor once", () => {
    expect(score("Genesis", ["Craterhoof Behemoth"]).engine).toBe(0);
    expect(score("Gravedigger", ["Craterhoof Behemoth"]).engine).toBe(0);
  });
});
