import { describe, expect, it } from "vitest";

import { engineScore } from "../bot/features.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import { A, B, spawn, table } from "./harness.js";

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

describe("a draw that counts something standing on the board", () => {
  const score = (game: Game, id: ReturnType<typeof spawn>): number => {
    invalidateComputedCache();
    return engineScore(game.state, game.registry, id);
  };

  it("is The One Ring's burden counters and the one its next use adds, up to the cap", () => {
    const game = four();
    const ring = spawn(game, "The One Ring", A);
    expect(score(game, ring)).toBe(1);
    game.state.objects[ring]!.counters["burden"] = 1;
    expect(score(game, ring)).toBe(2);
    game.state.objects[ring]!.counters["burden"] = 4;
    expect(score(game, ring)).toBe(3);
  });

  it("is what Zedruu has given away, and half a card with nothing given", () => {
    const game = four();
    const zedruu = spawn(game, "Zedruu the Greathearted", A);
    const none = score(game, zedruu);
    for (const name of ["Grizzly Bears", "Hill Giant"]) {
      const given = spawn(game, name, A);
      game.state.objects[given]!.controller = B;
    }
    expect(score(game, zedruu) - none).toBeCloseTo(1.5, 5);
  });

  it("counts its own controller's Shrines, and no one else's", () => {
    const game = four();
    const honden = spawn(game, "Honden of Seeing Winds", A);
    expect(score(game, honden)).toBe(1);
    spawn(game, "Honden of Life's Web", B);
    expect(score(game, honden)).toBe(1);
    spawn(game, "Honden of Life's Web", A);
    expect(score(game, honden)).toBe(2);
  });

  it("leaves a dear ability's count at one use a round", () => {
    // Slate of Ancestry: {4}, discard your hand, a card for each creature.
    const game = four();
    const slate = spawn(game, "Slate of Ancestry", A);
    for (let i = 0; i < 4; i++) spawn(game, "Grizzly Bears", A);
    expect(score(game, slate)).toBeLessThanOrEqual(1);
  });
});

// Found by scoring well-known permanents side by side (2026-12-21): a card an
// opponent sets off by something they seldom do was a card from each of them a
// round. Counted over 520 kept games, a player searches a library 0.15 times a
// round and activates a non-mana ability 0.32.
describe("a trigger on what opponents seldom do", () => {
  it("draws as often as they do it", () => {
    expect(engineOf(four(), "Archivist of Oghma")).toBeCloseTo(0.45, 2);
    expect(engineOf(four(), "Runic Armasaur")).toBeCloseTo(0.9, 2);
  });

  it("is about once a round in all where we make them do it", () => {
    expect(engineOf(four(), "Geth's Grimoire")).toBeCloseTo(1, 2);
  });

  it("leaves their spells as they were", () => {
    expect(engineOf(four(), "Rhystic Study")).toBeCloseTo(1.5, 2);
  });
});

// Counted by each permanent's own rounds on the battlefield in the kept games
// (2026-12-21).
describe("a trigger of our own that seldom fires", () => {
  it("counts attacking or blocking as little more than attacking", () => {
    expect(engineOf(four(), "Smuggler's Copter")).toBeCloseTo(1.2, 2);
  });

  it("draws nothing a round from what happens once", () => {
    for (const name of ["Derelict Attic", "Riptide Survivor"]) expect(engineOf(four(), name), name).toBe(0);
  });

  it("spreads what a count of counters pays over the rounds it takes", () => {
    // Midnight Clock: seven cards at the twelfth counter.
    expect(engineOf(four(), "Midnight Clock")).toBeCloseTo(1.05, 2);
  });

  it("draws at a share for being a target, and for our own second spell a turn", () => {
    expect(engineOf(four(), "Battle Mammoth")).toBeCloseTo(0.2, 2);
    expect(engineOf(four(), "Firja, Judge of Valor")).toBeCloseTo(0.375, 2);
  });
});
