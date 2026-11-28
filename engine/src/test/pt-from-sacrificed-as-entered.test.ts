/**
 * "As this creature enters, sacrifice any number of untapped Forests. Its
 * power and toughness are each equal to the number of Forests sacrificed as
 * it entered" (Wood Elemental): `CardDefinition.sacrificeOnEnter`, asked and
 * sacrificed as devour is (rule 614.12), read by the `"sacrificed-as-entered"`
 * count of a characteristic-defining ability (rule 604.3).
 */
import { describe, expect, it } from "vitest";

import { A, B, cast, lands, pt, spawn, table, toHand, zone } from "./harness.js";
import type { ObjectId } from "../primitives.js";

describe("P/T from what it sacrificed as it entered (Wood Elemental)", () => {
  it("offers only its controller's untapped Forests, and is as big as the Forests it took", () => {
    const { game, a } = table();
    lands(game, "Forest", 7);
    const tapped = spawn(game, "Forest", A, { tapped: true });
    const theirs = spawn(game, "Forest", B);
    const bears = spawn(game, "Grizzly Bears");
    let offered: readonly ObjectId[] = [];
    let taken: readonly ObjectId[] = [];
    a.choosePermanentsFn = (_view, eligible) => {
      offered = eligible;
      taken = eligible.slice(0, 2);
      return taken;
    };
    const elemental = toHand(game, "Wood Elemental");
    cast(game, elemental);
    // Four Forests paid for it: three untapped are left to offer.
    expect(offered).toHaveLength(3);
    expect(offered).not.toContain(tapped);
    expect(offered).not.toContain(theirs);
    expect(offered).not.toContain(bears);
    for (const id of taken) expect(zone(game, id)).toBe("graveyard");
    expect(zone(game, elemental)).toBe("battlefield");
    expect(pt(game, elemental)).toEqual({ power: 2, toughness: 2 });
  });

  it("sacrificing none, it's a 0/0 and dies", () => {
    const { game, a } = table();
    lands(game, "Forest", 6);
    a.choosePermanentsFn = () => [];
    const elemental = toHand(game, "Wood Elemental");
    cast(game, elemental);
    expect(zone(game, elemental)).toBe("graveyard");
  });

  it("is 0/0 off the battlefield", () => {
    const { game } = table();
    const elemental = toHand(game, "Wood Elemental");
    expect(pt(game, elemental)).toEqual({ power: 0, toughness: 0 });
  });
});
