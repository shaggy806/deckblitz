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
  counters,
  destroy,
  enter,
  keywords,
  lands,
  pt,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toHand,
  tokensNamed,
  toLibrary,
  toStep,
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

describe("a face-down permanent is turned face up for the morph cost it would have face up, if it would have one (rule 702.37e)", () => {
  const turnUp = (permanent: ObjectId) => ({ type: "turn-face-up", player: A, permanent, morph: true }) as const;
  /** The turn-face-up offers for `id`, by what they're paid for. */
  const ways = (game: Game, id: ObjectId): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "turn-face-up" && o.permanent === id ? [o.morph ?? "mana cost"] : []));

  it("not under what takes its abilities: an Aura on it, Humility, Dress Down", () => {
    const cases: readonly (readonly [string, (game: Game, angel: ObjectId) => void])[] = [
      ...["Kenrith's Transformation", "Darksteel Mutation", "Song of the Dryads", "Imprisoned in the Moon"].map(
        (aura) => [aura, (game: Game, angel: ObjectId) => void auraOn(game, aura, angel, B)] as const,
      ),
      ["Humility", (game) => void spawn(game, "Humility", B)],
      ["Dress Down", (game) => void spawn(game, "Dress Down", B)],
    ];
    for (const [name, take] of cases) {
      const { game } = table();
      lands(game, "Plains", 8);
      const angel = toHand(game, "Exalted Angel");
      cast(game, angel, { via: "face-down" });
      expect([game.canDispatch(turnUp(angel)), ways(game, angel)], "with nothing on it").toEqual([null, ["morph"]]);
      take(game, angel);
      expect(game.canDispatch(turnUp(angel)), name).not.toBeNull();
      expect(ways(game, angel), name).toEqual([]);
    }
  });

  it("asked of what it would be: a face-down Zoetic Cavern not under Blood Moon (its ruling), but under Humility", () => {
    const { game } = table();
    lands(game, "Wastes", 5);
    const cavern = toHand(game, "Zoetic Cavern");
    cast(game, cavern, { via: "face-down" });
    const humility = spawn(game, "Humility", B);
    expect(ways(game, cavern)).toEqual(["morph"]); // face up it's no creature
    destroy(game, humility);
    spawn(game, "Blood Moon", B);
    expect(ways(game, cavern)).toEqual([]);
    expect(types(game, cavern)).toEqual(["creature"]);
  });

  it("a Clone of a creature with morph has that creature's cost, once it's turned face down (rule 708.10)", () => {
    const { game, a } = table();
    lands(game, "Island", 9);
    const angel = spawn(game, "Exalted Angel", B);
    a.chooseCopyFn = () => angel;
    const clone = toHand(game, "Clone");
    cast(game, clone);
    cast(game, toHand(game, "Ixidron"));
    expect(pt(game, clone)).toEqual({ power: 2, toughness: 2 });
    lands(game, "Plains", 4);
    expect(ways(game, clone)).toEqual(["morph"]);
    game.dispatch(turnUp(clone));
    expect(pt(game, clone)).toEqual({ power: 4, toughness: 5 });
  });

  it("turned up without its abilities it has none that says \"as this is turned face up\" either (708.11): Hooded Hydra", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const hydra = toLibrary(game, "Hooded Hydra");
    game.debugApplyEffect(A, { kind: "manifest", who: "you" });
    expect(zone(game, hydra)).toBe("battlefield");
    auraOn(game, "Kenrith's Transformation", hydra, B);
    expect(ways(game, hydra)).toEqual(["mana cost"]);
    game.dispatch({ type: "turn-face-up", player: A, permanent: hydra });
    expect([pt(game, hydra), counters(game, hydra)]).toEqual([{ power: 3, toughness: 3 }, 0]);
  });
});

describe("a permanent turns over with day and night only while it has daybound or nightbound (rule 702.145)", () => {
  const become = (game: Game, value: "day" | "night"): void => {
    game.debugApplyEffect(A, { kind: "day-night", value });
    settle(game);
  };
  const face = (game: Game, id: ObjectId): number => game.state.objects[id].face ?? 0;

  it("Darksteel Mutation keeps Village Watch from it, and it turns over at once when the Aura goes (702.145c)", () => {
    const { game } = table();
    spawn(game, "Cult of the Waxing Moon", B); // "Whenever a permanent you control transforms into a non-Human creature, create a 2/2 green Wolf"
    const watch = spawn(game, "Village Watch", B);
    become(game, "day");
    const mutation = auraOn(game, "Darksteel Mutation", watch, A);
    expect(keywords(game, watch).has("daybound")).toBe(false);
    become(game, "night");
    expect([game.state.dayNight, face(game, watch), tokensNamed(game, "Wolf Token", B)]).toEqual(["night", 0, 0]);
    destroy(game, mutation);
    expect([face(game, watch), tokensNamed(game, "Wolf Token", B)]).toEqual([1, 1]);
    // And so for its nightbound face (702.145e-f).
    const again = auraOn(game, "Darksteel Mutation", watch, A);
    become(game, "day");
    expect(face(game, watch)).toBe(1);
    destroy(game, again);
    expect(face(game, watch)).toBe(0);
  });

  it("nor as a copy of something else, nor turned face down", () => {
    const { game } = table();
    lands(game, "Island", 9);
    const watch = spawn(game, "Village Watch");
    const captain = spawn(game, "Brutal Cathar", B);
    become(game, "day");
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Mirrorweave"), { targets: [ref(bears)] });
    become(game, "night");
    expect([face(game, watch), face(game, captain)]).toEqual([0, 0]);
    toStep(game, "precombat-main", B); // themselves again, and it's night
    expect([game.state.dayNight, face(game, watch), face(game, captain)]).toEqual(["night", 1, 1]);
  });

  it("under Humility it neither enters transformed at night nor makes it day (614.12, 702.145b, d)", () => {
    const { game } = table();
    lands(game, "Mountain", 5);
    const humility = spawn(game, "Humility", B);
    const watch = toHand(game, "Village Watch");
    cast(game, watch);
    expect(game.state.dayNight).toBeNull();
    destroy(game, humility);
    expect(game.state.dayNight).toBe("day");
    become(game, "night");
    expect(face(game, watch)).toBe(1);
    const second = spawn(game, "Humility", B);
    lands(game, "Mountain", 5);
    const late = toHand(game, "Village Watch");
    cast(game, late);
    expect(face(game, late)).toBe(0);
    destroy(game, second);
    expect(face(game, late)).toBe(1);
  });
});
