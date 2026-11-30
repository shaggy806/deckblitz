/**
 * An `enter` prohibition read "as entering" (Worms of the Earth's "lands
 * can't enter the battlefield", rule 614.12) judges a copy as the permanent it
 * would be: what it copies (layer 1) and the copy's exceptions too (rule
 * 707.9b) — Phyrexian Metamorph copying Grizzly Bears is an artifact.
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import { A, cast, lands, spawn, table, toHand, zone } from "./harness.js";

const BAN = "Test Artifact Ban";
const ban = defineCard({
  name: BAN,
  types: ["enchantment"],
  text: "Artifacts can't enter the battlefield.",
  static: [
    {
      affects: { scope: "self" },
      prohibits: [{ act: "enter", object: { type: "artifact" }, asEntering: true }],
      text: "Artifacts can't enter the battlefield.",
    },
  ],
});

describe("an as-entering enter prohibition and a copy's exceptions", () => {
  it("Phyrexian Metamorph copying a creature is still an artifact, and can't enter", () => {
    const { game, a } = table({ ownRegistry: true });
    game.registry.register(ban);
    spawn(game, BAN);
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Island", 4);
    a.chooseCopyFn = () => bears;
    const metamorph = toHand(game, "Phyrexian Metamorph");
    cast(game, metamorph);
    expect(zone(game, metamorph)).toBe("graveyard");
    expect(game.state.objects[bears].zone).toBe("battlefield");
    expect(A).toBe(game.state.objects[metamorph].owner);
  });
});
