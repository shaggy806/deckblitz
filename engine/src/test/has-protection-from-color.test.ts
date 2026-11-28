/**
 * `CardFilter.protectionFromColor` — "a creature with protection from [a
 * color]" (rule 702.16a). Escaped Shapeshifter is the proving card: flying,
 * first strike, trample and protection from each color an opponent's
 * creature not named Escaped Shapeshifter has, each on its own.
 */
import { describe, expect, it } from "vitest";

import { computeCharacteristics } from "../characteristics.js";
import { matchesFilter } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, C, keywords, spawn, table } from "./harness.js";

const protectedFrom = (game: Game, id: ObjectId): string[] =>
  [...computeCharacteristics(game.state, game.registry, id).protectionFrom.colors].sort();

describe("protectionFromColor", () => {
  it("matches a creature with protection from that color, and not another", () => {
    const { game } = table();
    const knight = spawn(game, "Black Knight");
    const bears = spawn(game, "Grizzly Bears");
    expect(matchesFilter(game.state, game.registry, knight, { protectionFromColor: "W" }, { you: A })).toBe(true);
    expect(matchesFilter(game.state, game.registry, knight, { protectionFromColor: "B" }, { you: A })).toBe(false);
    expect(matchesFilter(game.state, game.registry, bears, { protectionFromColor: "W" }, { you: A })).toBe(false);
  });
});

describe("Escaped Shapeshifter", () => {
  it("has nothing while no opponent's creature has those abilities", () => {
    const { game } = table();
    const shifter = spawn(game, "Escaped Shapeshifter");
    spawn(game, "Serra Angel"); // its controller's own
    spawn(game, "Grizzly Bears", B);
    expect(keywords(game, shifter).has("flying")).toBe(false);
    expect(protectedFrom(game, shifter)).toEqual([]);
  });

  it("copies flying, first strike, trample and each protection color from opponents' creatures", () => {
    const { game } = table({ players: 3 });
    const shifter = spawn(game, "Escaped Shapeshifter");
    spawn(game, "Serra Angel", B);
    spawn(game, "Black Knight", C); // first strike, protection from white
    spawn(game, "White Knight", B); // first strike, protection from black
    const kw = keywords(game, shifter);
    expect(kw.has("flying")).toBe(true);
    expect(kw.has("first-strike")).toBe(true);
    expect(kw.has("trample")).toBe(false);
    expect(kw.has("vigilance")).toBe(false);
    expect(protectedFrom(game, shifter)).toEqual(["B", "W"]);
  });

  it("doesn't count another Escaped Shapeshifter", () => {
    const { game } = table();
    const shifter = spawn(game, "Escaped Shapeshifter");
    const theirs = spawn(game, "Escaped Shapeshifter", B);
    spawn(game, "Colossal Dreadmaw", B);
    expect(keywords(game, shifter).has("trample")).toBe(true);
    // Theirs sees no trample on its own opponent's side; mine has it only
    // through the copy, which its name keeps out.
    expect(keywords(game, theirs).has("trample")).toBe(false);
  });
});
