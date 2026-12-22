/**
 * A permanent's colours in a view, and whether they are those of the card it
 * shows (`VisibleObject.printedColors`): the client draws the colours it has
 * now and says so where the art says otherwise — Dino DNA's "6/6 green
 * Dinosaur" copy of a black creature, Painter's Servant's chosen colour.
 */

import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import type { ObjectId } from "../primitives.js";
import { viewFor } from "../view.js";
import { A, B, activate, cast, lands, ref, spawn, table, toGraveyard, toHand } from "./harness.js";

describe("the colours a view gives", () => {
  it("a copy made another colour says what the card it shows is (Dino DNA)", () => {
    const { game } = table();
    lands(game, "Wastes", 7);
    const dna = spawn(game, "Dino DNA");
    const zombie = toGraveyard(game, "Walking Corpse");
    activate(game, dna, 0, { targets: [ref(zombie)] });
    activate(game, dna, 1, { targets: [ref(zombie)] });
    const token = game.battlefield.find((id) => game.state.objects[id].isToken === true)!;
    for (const viewer of [A, B]) {
      const seen = viewFor(game.state, game.registry, viewer).objects[token]!;
      expect(seen.copyOf ?? seen.cardName).toBe("Walking Corpse");
      expect(seen.colors).toEqual(["G"]);
      expect(seen.printedColors).toEqual(["B"]);
    }
  });

  it("so does a card given a colour beside its own (Painter's Servant)", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears", B);
    const island = spawn(game, "Island", B);
    const servant = spawn(game, "Painter's Servant");
    const seen = (id: ObjectId) => viewFor(game.state, game.registry, A).objects[id]!;
    expect(seen(bears).printedColors).toBeUndefined();
    game.state.objects[servant].chosenOnEnter = "U";
    invalidateComputedCache();
    expect([...seen(bears).colors].sort()).toEqual(["G", "U"]);
    expect(seen(bears).printedColors).toEqual(["G"]);
    expect(seen(island).colors).toEqual(["U"]);
    expect(seen(island).printedColors).toEqual([]);
  });

  it("nothing for a card as it's printed: a token, devoid, one that is all colours, a multicoloured one", () => {
    const { game } = table();
    lands(game, "Plains", 2);
    cast(game, toHand(game, "Raise the Alarm"));
    const soldier = game.battlefield.find((id) => game.state.objects[id].isToken === true)!;
    const ids = [soldier, ...["Eldrazi Skyspawner", "Transguild Courier", "Watchwolf", "Ornithopter"].map((name) => spawn(game, name))];
    const view = viewFor(game.state, game.registry, A);
    expect(ids.map((id) => [...view.objects[id]!.colors].sort().join(""))).toEqual(["W", "", "BGRUW", "GW", ""]);
    for (const id of ids) expect(view.objects[id]!.printedColors).toBeUndefined();
  });

  it("never says what a face-down permanent's card is (rule 708.2a)", () => {
    const { game } = table();
    lands(game, "Wastes", 3);
    const colossus = toHand(game, "Krosan Colossus");
    cast(game, colossus, { via: "face-down" });
    for (const viewer of [A, B]) {
      const seen = viewFor(game.state, game.registry, viewer).objects[colossus]!;
      expect(seen.colors).toEqual([]);
      expect(seen.printedColors).toBeUndefined();
    }
  });
});
