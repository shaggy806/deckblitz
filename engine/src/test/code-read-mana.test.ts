/**
 * What a read of the whole code found on 2026-12-23 about what costs, mana and
 * targets are asked: each question here had two answers, or was asked of
 * something that couldn't answer it.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, spawn, table } from "./harness.js";

describe("what a land with any-color Auras on it can be tapped for", () => {
  /** What tapping `land` is offered to make beside its own, a letter a unit. */
  const offered = (game: Game, land: ObjectId): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === land ? [(o.manaColors ?? []).join("")] : []));

  it("is each two colors once: {W} off one Aura and {U} off the other is {U} and {W}", () => {
    const { game } = table();
    const forest = spawn(game, "Forest");
    for (const aura of ["Fertile Ground", "Trace of Abundance"]) game.state.objects[spawn(game, aura)].attachedTo = forest;
    const picks = offered(game, forest);
    expect(picks).toHaveLength(15);
    expect(new Set(picks.map((pick) => [...pick].sort().join("")))).toHaveProperty("size", 15);
  });

  it("but {W} of a snow Aura's isn't {W} of the other's", () => {
    const { game } = table();
    const forest = spawn(game, "Forest");
    for (const aura of ["Fertile Ground", "Glittering Frost"]) game.state.objects[spawn(game, aura)].attachedTo = forest;
    expect(offered(game, forest)).toHaveLength(25);
  });
});
