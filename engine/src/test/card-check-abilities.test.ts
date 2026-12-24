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
  enter,
  lands,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toHand,
  types,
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
