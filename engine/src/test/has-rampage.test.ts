/**
 * "If it doesn't have rampage" — `CardFilter.hasKeyword: "rampage"`, read
 * off a permanent's triggered abilities stamped `keywordOf: "rampage"` as
 * they are now (rule 702.23a), granted ones included. Rapid Fire is the
 * proving card: first strike, and rampage 2 only to a creature without
 * rampage; cast only before blockers are declared (its ruling: before the
 * first combat's declare blockers step).
 */
import { describe, expect, it } from "vitest";

import { POOL_CARDS } from "../cards.js";
import type { Game } from "../game.js";
import { matchesFilter } from "../filter.js";
import type { ObjectId } from "../primitives.js";
import { A, B, attack, cast, keywords, lands, pt, ref, registryOf, spawn, table, toHand, toStep } from "./harness.js";

const hasRampage = (game: Game, id: ObjectId): boolean =>
  matchesFilter(game.state, registryOf(game), id, { hasKeyword: "rampage" }, { you: A });

const threeBlock = (game: Game, attacker: ObjectId): (() => { blocker: ObjectId; attacker: ObjectId }[]) => {
  const blockers = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
  return () => blockers.map((blocker) => ({ blocker, attacker }));
};

describe("hasKeyword: rampage", () => {
  it("is every pool card's rampage line, stamped keywordOf", () => {
    const printed = POOL_CARDS.filter((def) => /(^|\n|; |, )rampage \d/i.test(def.text) && !/gains? rampage|choose .*rampage/i.test(def.text));
    expect(printed.length).toBeGreaterThan(10);
    for (const def of printed) {
      expect(def.triggered.some((t) => t.keywordOf === "rampage"), def.name).toBe(true);
    }
  });

  it("reads a printed rampage, and none", () => {
    const { game } = table();
    const giant = spawn(game, "Craw Giant");
    const bears = spawn(game, "Grizzly Bears");
    expect(hasRampage(game, giant)).toBe(true);
    expect(hasRampage(game, bears)).toBe(false);
  });
});

describe("Rapid Fire", () => {
  it("gives a creature without rampage first strike and rampage 2", () => {
    const { game, a, b } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 4);
    cast(game, toHand(game, "Rapid Fire"), { targets: [ref(bears)] });
    expect(keywords(game, bears).has("first-strike")).toBe(true);
    expect(hasRampage(game, bears)).toBe(true);
    b.declareBlockersFn = threeBlock(game, bears);
    attack(game, a, [bears]);
    // Two blockers beyond the first: +4/+4.
    expect(pt(game, bears)).toEqual({ power: 6, toughness: 6 });
  });

  it("gives a creature that has rampage first strike only", () => {
    const { game, a, b } = table();
    const giant = spawn(game, "Craw Giant");
    lands(game, "Plains", 4);
    cast(game, toHand(game, "Rapid Fire"), { targets: [ref(giant)] });
    expect(keywords(game, giant).has("first-strike")).toBe(true);
    b.declareBlockersFn = threeBlock(game, giant);
    attack(game, a, [giant]);
    // Its own rampage 2 alone: 6/4 + 4/4.
    expect(pt(game, giant)).toEqual({ power: 10, toughness: 8 });
  });

  it("a second Rapid Fire adds no second rampage", () => {
    const { game, a, b } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 8);
    cast(game, toHand(game, "Rapid Fire"), { targets: [ref(bears)] });
    cast(game, toHand(game, "Rapid Fire"), { targets: [ref(bears)] });
    b.declareBlockersFn = threeBlock(game, bears);
    attack(game, a, [bears]);
    expect(pt(game, bears)).toEqual({ power: 6, toughness: 6 });
  });

  it("can't be cast after combat", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Plains", 4);
    toStep(game, "postcombat-main");
    expect(() => cast(game, toHand(game, "Rapid Fire"), { targets: [ref(bears)] })).toThrow();
  });
});
