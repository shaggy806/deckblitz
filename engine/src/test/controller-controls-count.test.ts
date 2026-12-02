/**
 * `CardFilter.controllerControlsCount`: a filter on how many permanents of a
 * kind the matched object's own controller controls — Sheltering Prayers'
 * "basic lands each player controls have shroud as long as that player
 * controls three or fewer lands", read per land from its controller's side.
 */

import { describe, expect, it } from "vitest";

import { matchesFilter } from "../filter.js";
import { A, B, cast, keywords, lands, ref, registryOf, settle, spawn, table, toHand } from "./harness.js";

describe("controllerControlsCount", () => {
  it("matches by the count its controller controls, not the asker's", () => {
    const { game } = table();
    const [mine] = lands(game, "Plains", 4, A);
    const [theirs] = lands(game, "Forest", 2, B);
    const filter = { controllerControlsCount: { filter: { type: "land" as const }, count: { op: "lte" as const, n: 3 } } };
    expect(matchesFilter(game.state, registryOf(game), mine, filter, { you: A })).toBe(false);
    expect(matchesFilter(game.state, registryOf(game), theirs, filter, { you: A })).toBe(true);
  });
});

describe("Sheltering Prayers", () => {
  it("gives shroud to the basic lands of each player with three or fewer lands", () => {
    const { game } = table();
    spawn(game, "Sheltering Prayers", A);
    const mine = lands(game, "Plains", 4, A);
    const theirs = lands(game, "Forest", 2, B);
    const den = spawn(game, "Ancient Den", B);
    settle(game);
    // Bob has three lands: his basics have shroud, his nonbasic doesn't.
    for (const id of theirs) expect(keywords(game, id).has("shroud")).toBe(true);
    expect(keywords(game, den).has("shroud")).toBe(false);
    // Alice has four: hers don't.
    for (const id of mine) expect(keywords(game, id).has("shroud")).toBe(false);
  });

  it("stops once that player controls a fourth land, so its basics can be targeted again", () => {
    const { game } = table();
    spawn(game, "Sheltering Prayers", A);
    lands(game, "Mountain", 3, A);
    const [forest] = lands(game, "Forest", 3, B);
    settle(game);
    const rain = toHand(game, "Stone Rain", A);
    expect(() => cast(game, rain, { targets: [ref(forest)] })).toThrow();
    lands(game, "Forest", 1, B);
    expect(keywords(game, forest).has("shroud")).toBe(false);
    cast(game, rain, { targets: [ref(forest)] });
    expect(game.state.objects[forest]?.zone).toBe("graveyard");
  });
});
