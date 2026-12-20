import { describe, expect, it } from "vitest";

import { engineScore } from "../bot/features.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import { A, spawn, table } from "./harness.js";

// The kept game ZHTSY, turn 17 (2026-12-19): on three lands with a full hand
// the bot cast King T'Challa ("whenever a player draws their second card each
// turn, you draw a card") over Herald's Horn. The evaluation read him as an
// engine of three cards a round, the cap: a trigger on anyone's draw counted
// once a player a round, whatever it counts to. Over the 544 kept games a
// player draws a second card on 17% of turns and casts a second spell on 25%.

/** Alice's main phase at a table of four. */
function four(): Game {
  const { game } = table({ players: 4 });
  return game;
}

const engineOf = (game: Game, name: string): number => {
  const id = spawn(game, name, A);
  invalidateComputedCache();
  return engineScore(game.state, game.registry, id);
};

describe("a trigger that counts to the second of something each turn", () => {
  it("draws for a player's second card a turn at the rate players draw one", () => {
    // 0.17 a player a round: us and three opponents.
    expect(engineOf(four(), "King T'Challa")).toBeCloseTo(0.68, 2);
    // An opponent's alone: three of them.
    expect(engineOf(four(), "Faerie Mastermind")).toBeCloseTo(0.51, 2);
  });

  it("draws for an opponent's second spell a turn at the rate they cast one", () => {
    expect(engineOf(four(), "Kraum, Ludevic's Opus")).toBeCloseTo(0.75, 2);
  });

  it("leaves a trigger on every draw at once a player a round", () => {
    // Consecrated Sphinx: two cards for each card an opponent draws, capped.
    expect(engineOf(four(), "Consecrated Sphinx")).toBe(3);
    expect(engineOf(four(), "Phyrexian Arena")).toBe(1);
  });
});

describe("a trigger's look at the top of the library that may put a card in hand", () => {
  it("is a third of a card where it takes one kind of card", () => {
    // Herald's Horn: the top card, if it is a creature of the chosen type.
    expect(engineOf(four(), "Herald's Horn")).toBeCloseTo(1 / 3, 3);
  });

  it("is the card where it takes whatever is there", () => {
    // Dark Confidant: the top card, every upkeep.
    expect(engineOf(four(), "Dark Confidant")).toBe(1);
  });
});
