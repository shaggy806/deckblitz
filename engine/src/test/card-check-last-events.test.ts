import { describe, expect, it } from "vitest";
import { A, B, cast, checkStateBased, counters, hand, lands, spawn, table, toHand, zone } from "./harness.js";
import type { Table } from "./harness.js";

type Game = Table["game"];
type ObjectId = ReturnType<typeof toHand>;

/** Bob's permanents of these names, entering in this order; `on` puts an Aura or Equipment (its place in the list) on another of them. */
function bobs(game: Game, names: readonly string[], on: Readonly<Record<number, number>> = {}): ObjectId[] {
  const ids = names.map((name) => spawn(game, name, B));
  for (const [what, host] of Object.entries(on)) game.state.objects[ids[Number(what)]].attachedTo = ids[host];
  checkStateBased(game);
  return ids;
}

const zones = (game: Game, ids: readonly ObjectId[]): string[] => ids.map((id) => zone(game, id));

describe("What would save a permanent from a wipe, destroyed by it too", () => {
  // The first of the two is right today.
  it.each([
    ["the Mystic last", ["Craw Wurm", "Rancor", "Umbra Mystic"], 0, 1],
    ["the Mystic first", ["Umbra Mystic", "Craw Wurm", "Rancor"], 1, 2],
  ] as const)("Wrath of God: the Aura that Umbra Mystic gives umbra armor saves its creature, though the Mystic is destroyed with it (%s)", (_order, names, wurm, rancor) => {
    const { game } = table();
    lands(game, "Plains", 4, A);
    const ids = bobs(game, names, { [rancor]: wurm });
    cast(game, toHand(game, "Wrath of God", A));
    // The Rancor is destroyed instead, and goes back to bob's hand.
    const after = { "Craw Wurm": "battlefield", Rancor: "hand", "Umbra Mystic": "graveyard" };
    expect(Object.fromEntries(names.map((name, i) => [name, zone(game, ids[i])]))).toEqual(after);
  });

  it("Ruinous Ultimatum: an umbra saves the creature it is on, though both are destroyed at once and the umbra is the older (Bruna, Light of Alabaster took it over)", () => {
    const { game } = table();
    lands(game, "Mountain", 2, A);
    lands(game, "Plains", 3, A);
    lands(game, "Swamp", 2, A);
    const ids = bobs(game, ["Bear Umbra", "Bruna, Light of Alabaster"], { 0: 1 });
    cast(game, toHand(game, "Ruinous Ultimatum", A));
    // The umbras' ruling: "If a spell or ability would destroy both an Aura with umbra armor and the creature it's enchanting at the same time, umbra armor's effect will save the enchanted creature".
    expect(zones(game, ids)).toEqual(["graveyard", "battlefield"]);
  });

  it("Day of Judgment: Dr. McCoy, Surly Surgeon saves a creature with a +1/+1 counter, though destroyed with it and the older", () => {
    const { game } = table();
    lands(game, "Plains", 4, A);
    const ids = bobs(game, ["Dr. McCoy, Surly Surgeon", "Grizzly Bears", "Hill Giant"]);
    game.state.objects[ids[1]].counters["+1/+1"] = 1;
    cast(game, toHand(game, "Day of Judgment", A));
    expect(zones(game, ids)).toEqual(["graveyard", "battlefield", "graveyard"]);
    expect(counters(game, ids[1])).toBe(0);
  });

  it("Ruinous Ultimatum: a creature and both its umbras lose the umbras alone, and an umbra elsewhere saves nothing", () => {
    const { game } = table();
    lands(game, "Mountain", 2, A);
    lands(game, "Plains", 3, A);
    lands(game, "Swamp", 2, A);
    const ids = bobs(game, ["Bear Umbra", "Bear Umbra", "Craw Wurm", "Grizzly Bears"], { 0: 2, 1: 2 });
    cast(game, toHand(game, "Ruinous Ultimatum", A));
    expect(zones(game, ids)).toEqual(["graveyard", "graveyard", "battlefield", "graveyard"]);
  });
});
