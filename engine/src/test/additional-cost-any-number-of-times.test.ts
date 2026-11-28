/**
 * "As an additional cost to cast this spell, you may pay {1}{G} any number of
 * times" (Taste of Paradise): an optional additional cost paid any number of
 * times that isn't multikicker (rule 118.8) — `kicker` with `multi: true` and
 * `keyword: "additional cost"`. Offered once per affordable count, counted by
 * `timesKicked`, and a spell cast paying it isn't a kicked spell to anything
 * else (702.33d is kicker's).
 */
import { describe, expect, it } from "vitest";

import { A, cast, lands, life, spawn, table, toHand, hand } from "./harness.js";

describe("Taste of Paradise", () => {
  it("gains 3 life, and 3 more for each {1}{G} paid", () => {
    for (const times of [0, 1, 2]) {
      const { game } = table();
      lands(game, "Forest", 8);
      const taste = toHand(game, "Taste of Paradise");
      cast(game, taste, times === 0 ? {} : { kicked: true, kickCount: times });
      expect(life(game, A)).toBe(20 + 3 + 3 * times);
    }
  });

  it("is offered once per number of times the mana pays for", () => {
    const { game } = table();
    lands(game, "Forest", 8);
    const taste = toHand(game, "Taste of Paradise");
    const counts = game
      .legalActions(A)
      .flatMap((a) => (a.kind === "cast-spell" && a.card === taste ? [a.kickCount ?? 0] : []))
      .sort();
    expect(counts).toEqual([0, 1, 2]);
  });

  it("isn't a kicked spell to Coralhelm Chronicler", () => {
    const { game } = table();
    lands(game, "Forest", 6);
    spawn(game, "Coralhelm Chronicler");
    const taste = toHand(game, "Taste of Paradise");
    const before = hand(game, A).length;
    cast(game, taste, { kicked: true, kickCount: 1 });
    expect(life(game, A)).toBe(26);
    expect(hand(game, A).length).toBe(before - 1);
  });
});
