/**
 * "As this creature enters, sacrifice any number of creatures. This
 * creature's power becomes the total power of those creatures and its
 * toughness becomes their total toughness" (Dracoplasm):
 * `sacrificeOnEnter.setsPt: "total"`, the totals of what was sacrificed as it
 * last existed, set as a copiable value (rule 707.2).
 */
import { describe, expect, it } from "vitest";

import { A, cast, lands, pt, spawn, table, toHand, zone } from "./harness.js";

describe("P/T from the total of what it sacrificed as it entered (Dracoplasm)", () => {
  it("is the total power and toughness of the creatures it took", () => {
    const { game, a } = table();
    lands(game, "Island", 1);
    lands(game, "Mountain", 1);
    const giant = spawn(game, "Hill Giant");
    const bears = spawn(game, "Grizzly Bears");
    const kept = spawn(game, "Llanowar Elves");
    a.choosePermanentsFn = () => [giant, bears];
    const plasm = toHand(game, "Dracoplasm");
    cast(game, plasm);
    expect(zone(game, giant)).toBe("graveyard");
    expect(zone(game, bears)).toBe("graveyard");
    expect(zone(game, kept)).toBe("battlefield");
    expect(pt(game, plasm)).toEqual({ power: 5, toughness: 5 });
  });

  it("sacrificing none, it's a 0/0 and dies", () => {
    const { game, a } = table();
    lands(game, "Island", 1);
    lands(game, "Mountain", 1);
    spawn(game, "Grizzly Bears", A);
    a.choosePermanentsFn = () => [];
    const plasm = toHand(game, "Dracoplasm");
    cast(game, plasm);
    expect(zone(game, plasm)).toBe("graveyard");
  });

  it("losing its abilities later keeps the P/T it entered with (a copiable value, not a static)", () => {
    const { game, a } = table();
    lands(game, "Island", 1);
    lands(game, "Mountain", 1);
    const bears = spawn(game, "Grizzly Bears");
    a.choosePermanentsFn = () => [bears];
    const plasm = toHand(game, "Dracoplasm");
    cast(game, plasm);
    // Dress Down: creatures lose all abilities.
    spawn(game, "Dress Down");
    expect(pt(game, plasm)).toEqual({ power: 2, toughness: 2 });
  });
});
