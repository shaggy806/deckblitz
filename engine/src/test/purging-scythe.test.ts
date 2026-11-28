/**
 * Purging Scythe: "the creature with the least toughness" among every
 * creature on the battlefield, untargeted, its controller choosing among a
 * tie as the ability resolves — Drop of Honey's `greatestInZone` `least`
 * shape over toughness (no engine code).
 */
import { describe, expect, it } from "vitest";

import { B, pickPermanents, spawn, table, toStep, zone } from "./harness.js";

describe("Purging Scythe", () => {
  it("deals 2 damage to the creature with the least toughness, whoever controls it", () => {
    const { game } = table();
    spawn(game, "Purging Scythe");
    const bears = spawn(game, "Grizzly Bears");
    const elves = spawn(game, "Llanowar Elves", B);
    toStep(game, "draw");
    expect(zone(game, elves)).toBe("graveyard");
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("you choose among creatures tied for least toughness", () => {
    const { game, a } = table();
    spawn(game, "Purging Scythe");
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    const wurm = spawn(game, "Craw Wurm", B);
    const seen = pickPermanents(a, theirs);
    toStep(game, "draw");
    expect(seen.offered).toEqual(expect.arrayContaining([mine, theirs]));
    expect(seen.offered).not.toContain(wurm);
    expect(zone(game, theirs)).toBe("graveyard");
    expect(zone(game, mine)).toBe("battlefield");
  });

  it("damages the least-toughness creature even if it survives", () => {
    const { game } = table();
    spawn(game, "Purging Scythe");
    const wurm = spawn(game, "Craw Wurm", B);
    toStep(game, "draw");
    expect(zone(game, wurm)).toBe("battlefield");
    expect(game.state.objects[wurm]?.damageMarked).toBe(2);
  });
});
