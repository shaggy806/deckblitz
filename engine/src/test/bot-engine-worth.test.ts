/**
 * Readings of the board that were off, each from a turn a person played better
 * in the kept games (2026-12-22): a permanent's abilities with nothing to run
 * on (`ableNow`), a land that only catches us up (`earlyMana`), and what
 * Equipment pays on a creature handed round the table (`roamHits`).
 */

import { describe, expect, it } from "vitest";

import { playerFeatures } from "../bot/features.js";
import type { PlayerFeatures } from "../bot/features.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, lands, nextTurn, registryOf, spawn, table, toGraveyard } from "./harness.js";

const read = (game: Game, player: PlayerId = A, isMe = player === A): PlayerFeatures =>
  playerFeatures(game.state, registryOf(game), player, isMe, 7);

describe("a permanent with nothing to run on", () => {
  it("makes no tokens while there is no creature card to copy", () => {
    const { game } = table({ players: 2 });
    spawn(game, "Feldon of the Third Path");
    expect(read(game).tokenEngines).toBe(0);
    toGraveyard(game, "Forest");
    toGraveyard(game, "Craw Wurm", B);
    expect(read(game).tokenEngines).toBe(0);
    toGraveyard(game, "Craw Wurm");
    expect(read(game).tokenEngines).toBeGreaterThan(0);
  });

  it("is worth no more than its card with nothing to sacrifice to it", () => {
    const { game } = table({ players: 2 });
    spawn(game, "Industrial Advancement");
    const alone = read(game);
    spawn(game, "Craw Wurm", B);
    expect(read(game).standingEffects).toBe(alone.standingEffects);
    spawn(game, "Craw Wurm");
    const fed = read(game);
    const all = (f: PlayerFeatures): number => f.standingEffects + f.valueEngines + f.drawEngines + f.tokenEngines;
    expect(all(fed)).toBeGreaterThan(all(alone));
  });
});

describe("a permanent that has only some of what it prints", () => {
  it("counts the half of a Siege that was chosen", () => {
    const rate = (chosen: string, graveyard: readonly string[]): number => {
      const { game } = table({ players: 4 });
      const siege = spawn(game, "Palace Siege");
      for (const card of graveyard) toGraveyard(game, card);
      game.state.objects[siege].chosenOnEnter = chosen;
      const { drawEngines, valueEngines, standingEffects } = read(game);
      return drawEngines + valueEngines + standingEffects;
    };
    // Khans is a creature card back a turn, Dragons 2 life from each opponent.
    expect(rate("Khans", ["Craw Wurm"])).toBeGreaterThan(rate("Dragons", ["Craw Wurm"]));
    expect(rate("Dragons", [])).toBeGreaterThan(rate("Khans", []));
  });
});

describe("our own land drops", () => {
  /** What the third land is worth early, in round five. */
  const third = (isMe: boolean): number => {
    const { game } = table({ players: 2 });
    for (let i = 0; i < 8; i += 1) nextTurn(game);
    lands(game, "Forest", 2);
    const before = read(game, A, isMe).earlyMana;
    lands(game, "Forest", 1);
    return read(game, A, isMe).earlyMana - before;
  };

  it("missed are missing from what mana early is worth, for us alone", () => {
    expect(third(true)).toBeGreaterThan(0);
    // As an opponent sees it, a land short costs what a land does and no more.
    expect(third(false)).toBe(0);
  });
});

describe("a creature handed round the table", () => {
  it("is worth more in Equipment that pays for the damage it deals", () => {
    const { game } = table({ players: 4 });
    const slicer = spawn(game, "Slicer, Hired Muscle");
    const stick = spawn(game, "Beamtown Beatstick");
    const loose = read(game).valueEngines;
    game.state.objects[stick].attachedTo = slicer;
    invalidateComputedCache();
    expect(read(game).valueEngines).toBeGreaterThan(loose);
  });
});
