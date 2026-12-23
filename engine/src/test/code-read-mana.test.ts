/**
 * What a read of the whole code found on 2026-12-23 about what costs, mana and
 * targets are asked: each question here had two answers, or was asked of
 * something that couldn't answer it.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import { poolCounts } from "../mana.js";
import type { ManaType } from "../mana.js";
import type { ObjectId } from "../primitives.js";
import { A, activate, B, cast, lands, life, spawn, table, toHand, zone } from "./harness.js";

/** Alice's mana, the types she has some of. */
const pool = (game: Game): Partial<Record<ManaType, number>> =>
  Object.fromEntries(Object.entries(poolCounts(game.state.players[A].manaPool)).filter(([, n]) => n > 0));

describe("a triggered mana ability triggers an additional time too (rules 603.2d, 605.4)", () => {
  it("Kinnan's, with Annie Joins Up: Sol Ring makes four", () => {
    const { game } = table();
    spawn(game, "Kinnan, Bonder Prodigy");
    spawn(game, "Annie Joins Up");
    const ring = spawn(game, "Sol Ring");
    activate(game, ring);
    expect(pool(game)).toEqual({ C: 4 });
  });

  it("and it pays for a spell that costs four", () => {
    const { game } = table();
    spawn(game, "Kinnan, Bonder Prodigy");
    spawn(game, "Annie Joins Up");
    spawn(game, "Sol Ring");
    const throne = toHand(game, "Roaming Throne");
    cast(game, throne);
    expect(zone(game, throne)).toBe("battlefield");
  });

  /** Alice's board with Fractured Realm out: "If a triggered ability of a
   * permanent you control triggers, that ability triggers an additional time." */
  const fractured = (): Game => {
    const { game } = table();
    lands(game, "Island", 7);
    cast(game, toHand(game, "Mirror Room // Fractured Realm"), { face: 2 });
    return game;
  };

  it("Mirari's Wake's and an Aura's, with Fractured Realm", () => {
    const game = fractured();
    spawn(game, "Mirari's Wake");
    const forest = spawn(game, "Forest");
    game.state.objects[spawn(game, "Wild Growth")].attachedTo = forest;
    activate(game, forest);
    // Its own, two from the Wake and two from the Growth.
    expect(pool(game)).toEqual({ G: 5 });
  });

  it("each time it makes its own choice: two colors off Fertile Ground", () => {
    const game = fractured();
    const forest = spawn(game, "Forest");
    game.state.objects[spawn(game, "Fertile Ground")].attachedTo = forest;
    const picks = game
      .legalActions(A)
      .flatMap((o) => (o.kind === "activate-ability" && o.source === forest ? [(o.manaColors ?? []).join("")] : []));
    // {W} then {U} is {U} then {W}.
    expect(picks).toHaveLength(15);
    expect(picks).toContain("WU");
    game.dispatch({ type: "activate-ability", player: A, source: forest, abilityIndex: 0, targets: [], manaColors: ["W", "U"] });
    expect(pool(game)).toEqual({ G: 1, W: 1, U: 1 });
  });

  it("and does the rest of what it does: Overabundance's damage", () => {
    const game = fractured();
    spawn(game, "Overabundance");
    activate(game, spawn(game, "Forest"));
    expect(pool(game)).toEqual({ G: 3 });
    expect(life(game)).toBe(18);
  });

  it("not one the doubler doesn't reach: Annie Joins Up speaks of legendary creatures, hers", () => {
    const { game } = table();
    spawn(game, "Annie Joins Up", B);
    spawn(game, "Kinnan, Bonder Prodigy");
    const ring = spawn(game, "Sol Ring");
    activate(game, ring);
    expect(pool(game)).toEqual({ C: 3 });
    const other = table().game;
    spawn(other, "Annie Joins Up");
    spawn(other, "Crypt Ghast");
    const swamp = spawn(other, "Swamp");
    activate(other, swamp);
    expect(pool(other)).toEqual({ B: 2 });
  });
});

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
