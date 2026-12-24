/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about abilities a permanent has lost, borrowed or used up, and
 * what a copy keeps.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  activate,
  B,
  C,
  cast,
  checkStateBased,
  controller,
  destroy,
  enter,
  lands,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toHand,
  types,
  zone,
} from "./harness.js";

/** `name`, put onto the battlefield under `player` attached to `host` (no cast
 * to pay for). */
function auraOn(game: Game, name: string, host: ObjectId, player: PlayerId): ObjectId {
  const id = toHand(game, name, player);
  game.debugApplyEffect(player, { kind: "put-onto-battlefield", target: 1, attachedTo: 0 }, [ref(host), ref(id)]);
  settle(game);
  checkStateBased(game);
  settle(game);
  expect(game.state.objects[id].attachedTo).toBe(host);
  return id;
}

/** What `player` may activate of `id` now, in words. */
const abilities = (game: Game, id: ObjectId, player: PlayerId = A): string[] =>
  game
    .legalActions(player)
    .filter((o) => o.kind === "activate-ability" && o.source === id)
    .map((o) => (o as unknown as { text: string }).text);

describe("a permanent made a basic land type has no ability of its own left (rule 305.7), a land-type setter neither (613.8a)", () => {
  it("Blood Moon under Song of the Dryads: nonbasic lands are themselves again, and one entering enters as it says", () => {
    const { game } = table();
    const moon = spawn(game, "Blood Moon", B);
    const tower = spawn(game, "Reliquary Tower");
    expect(subtypes(game, tower)).toEqual(["Mountain"]);
    expect(game.state.objects[enter(game, "Temple of Mystery")].tapped).toBe(false);
    auraOn(game, "Song of the Dryads", moon, A);
    expect([types(game, moon), subtypes(game, moon)]).toEqual([["land"], ["Forest"]]);
    expect(subtypes(game, tower)).toEqual([]);
    expect(abilities(game, tower)).toEqual(["{T}: Add {C}."]);
    expect(game.state.objects[enter(game, "Temple of Mystery")].tapped).toBe(true);
  });

  it("…and so for whatever else sets lands' types: a Magus, Harbinger of the Seas, Celestial Dawn, Conversion", () => {
    const cases = [
      ["Magus of the Moon", "Reliquary Tower", ["Mountain"]],
      ["Harbinger of the Seas", "Reliquary Tower", ["Island"]],
      ["Celestial Dawn", "Reliquary Tower", ["Plains"]],
      ["Conversion", "Mountain", ["Plains"]],
    ] as const;
    for (const [name, land, made] of cases) {
      const { game } = table();
      const setter = spawn(game, name);
      const id = spawn(game, land);
      const own = land === "Mountain" ? ["Mountain"] : [];
      expect(subtypes(game, id), name).toEqual(made);
      auraOn(game, "Song of the Dryads", setter, B);
      expect(subtypes(game, id), `${name} under the Song`).toEqual(own);
      expect(subtypes(game, setter), name).toEqual(["Forest"]);
    }
  });

  it("a Song on the Song on Blood Moon gives Blood Moon its ability back", () => {
    const { game } = table();
    const moon = spawn(game, "Blood Moon", B);
    const tower = spawn(game, "Reliquary Tower");
    const song = auraOn(game, "Song of the Dryads", moon, A);
    expect(subtypes(game, tower)).toEqual([]);
    auraOn(game, "Song of the Dryads", song, B);
    expect(types(game, moon)).toEqual(["enchantment"]);
    // The first Song is itself a nonbasic land now.
    expect([subtypes(game, tower), subtypes(game, song)]).toEqual([["Mountain"], ["Mountain"]]);
  });
});

describe("an Aura made something else is no Aura: it comes off and stays (rule 704.5p, Song of the Dryads' ruling)", () => {
  for (const [name, type] of [["Song of the Dryads", "land"], ["Minimus Containment", "artifact"]] as const) {
    it(`Control Magic under ${name} gives the creature back, and goes to the graveyard once it's an Aura again`, () => {
      const { game } = table();
      const giant = spawn(game, "Hill Giant", B);
      const magic = auraOn(game, "Control Magic", giant, A);
      expect(controller(game, giant)).toBe(A);
      const song = auraOn(game, name, magic, B);
      expect([types(game, magic), zone(game, magic)]).toEqual([[type], "battlefield"]);
      expect(game.state.objects[magic].attachedTo).toBeNull();
      expect(controller(game, giant)).toBe(B);
      // An Aura attached to nothing (704.5m).
      destroy(game, song, A);
      expect(zone(game, magic)).toBe("graveyard");
      expect(controller(game, giant)).toBe(B);
    });
  }

  it("made a land it doesn't go with what it enchanted: a Pacifism's creature, the player a Curse was on", () => {
    const { game } = table({ players: 3 });
    const bears = spawn(game, "Grizzly Bears");
    const pacifism = auraOn(game, "Pacifism", bears, C);
    auraOn(game, "Song of the Dryads", pacifism, A);
    lands(game, "Mountain", 1);
    const curse = toHand(game, "Curse of Opulence");
    cast(game, curse, { targets: [ref(B)] });
    auraOn(game, "Song of the Dryads", curse, C);
    destroy(game, bears, C);
    game.concede(B);
    game.advanceUntil((s) => s.awaiting === null);
    checkStateBased(game);
    expect([zone(game, pacifism), zone(game, curse)]).toEqual(["battlefield", "battlefield"]);
  });

  it("a bestowed creature made a land comes off too, and is a creature once the Song has gone (rule 702.103f)", () => {
    const { game } = table();
    lands(game, "Forest", 5);
    const bears = spawn(game, "Grizzly Bears");
    const satyr = toHand(game, "Boon Satyr");
    cast(game, satyr, { overload: true, targets: [ref(bears)] });
    expect(game.state.objects[satyr].attachedTo).toBe(bears);
    const song = auraOn(game, "Song of the Dryads", satyr, B);
    expect([types(game, satyr), game.state.objects[satyr].attachedTo]).toEqual([["land"], null]);
    destroy(game, song, A);
    expect([zone(game, satyr), types(game, satyr)]).toEqual(["battlefield", ["enchantment", "creature"]]);
  });
});
