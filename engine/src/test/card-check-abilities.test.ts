/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about abilities a permanent has lost, borrowed or used up, and
 * what a copy keeps.
 */
import { describe, expect, it } from "vitest";

import { ScriptedController } from "../controller.js";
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
  hand,
  keywords,
  lands,
  life,
  named,
  pickFromZone,
  pickModes,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toLibrary,
  toStep,
  types,
  watchTargets,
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

describe("\"creatures with no abilities\" passes by one that was given any (rule 113.3; Ruxa's and Muraganda Petroglyphs' rulings)", () => {
  /** What a vanilla creature of alice's is with Muraganda Petroglyphs out
   * ("Creatures with no abilities get +2/+2") and then `given` something. */
  const after = (creature: string, given: (game: Game, id: ObjectId) => void): { power: number; toughness: number } => {
    const { game } = table();
    lands(game, "Wastes", 4);
    lands(game, "Forest", 4);
    spawn(game, "Muraganda Petroglyphs");
    const id = spawn(game, creature);
    given(game, id);
    return pt(game, id);
  };
  const equipped = (name: string) => (game: Game, id: ObjectId) => activate(game, spawn(game, name), 0, { targets: [ref(id)] });
  const beside = (name: string) => (game: Game) => void spawn(game, name);

  it("landwalk of a kind, toxic, hexproof from a colour, a quoted static ability, as much as a keyword", () => {
    expect({
      nothing: after("Grizzly Bears", () => {}),
      "Swiftfoot Boots": after("Grizzly Bears", equipped("Swiftfoot Boots")),
      "Trailblazer's Boots": after("Grizzly Bears", equipped("Trailblazer's Boots")),
      "Prosthetic Injector (+0/+2)": after("Grizzly Bears", equipped("Prosthetic Injector")),
      "Lymph Sliver": after("Metallic Sliver", beside("Lymph Sliver")),
      "Tam, Mindful First-Year": after("Grizzly Bears", beside("Tam, Mindful First-Year")),
      "Traveler's Cloak": after("Grizzly Bears", (game, id) => void auraOn(game, "Traveler's Cloak", id, A)),
      "Bewitching Leechcraft": after("Grizzly Bears", (game, id) => void auraOn(game, "Bewitching Leechcraft", id, B)),
    }).toEqual({
      nothing: { power: 4, toughness: 4 },
      "Swiftfoot Boots": { power: 2, toughness: 2 },
      "Trailblazer's Boots": { power: 2, toughness: 2 },
      "Prosthetic Injector (+0/+2)": { power: 2, toughness: 4 },
      "Lymph Sliver": { power: 1, toughness: 1 },
      "Tam, Mindful First-Year": { power: 2, toughness: 2 },
      "Traveler's Cloak": { power: 2, toughness: 2 },
      "Bewitching Leechcraft": { power: 2, toughness: 2 },
    });
  });

  it("the ability a copy effect says it has is one too: Sakashima of a Thousand Faces as a Grizzly Bears", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    spawn(game, "Muraganda Petroglyphs");
    const bears = spawn(game, "Grizzly Bears");
    a.chooseCopyFn = () => bears;
    const sakashima = toHand(game, "Sakashima of a Thousand Faces");
    cast(game, sakashima);
    expect([pt(game, bears), pt(game, sakashima)]).toEqual([{ power: 4, toughness: 4 }, { power: 2, toughness: 2 }]);
  });

  it("but not \"can't be the target of …\", which is no ability (113.12): Dense Foliage", () => {
    expect(after("Grizzly Bears", beside("Dense Foliage"))).toEqual({ power: 4, toughness: 4 });
  });

  it("asked outside the layers too: Ruxa, Patient Professor and a Boots-wearer", () => {
    const { game } = table();
    lands(game, "Wastes", 2);
    spawn(game, "Ruxa, Patient Professor");
    const bears = spawn(game, "Grizzly Bears");
    expect(pt(game, bears)).toEqual({ power: 3, toughness: 3 });
    activate(game, spawn(game, "Trailblazer's Boots"), 0, { targets: [ref(bears)] });
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
  });
});

/** What a permanent is called now: the card it's a copy of, or its own. */
const nameNow = (game: Game, id: ObjectId): string => game.state.objects[id].copyOf ?? game.state.objects[id].cardName;
/** Each player passes once: the top of the stack resolves. */
const resolveOne = (game: Game): void => {
  game.dispatch({ type: "pass-priority", player: A });
  game.dispatch({ type: "pass-priority", player: B });
};
/** Mirage Mirror's ability twice on the stack: it's a copy of `first` until
 * the other one resolves, then of `then`. */
const copying = (game: Game, mirror: ObjectId, first: ObjectId, then: ObjectId): void => {
  activate(game, mirror, 0, { targets: [ref(then)], settle: false });
  activate(game, mirror, 0, { targets: [ref(first)], settle: false });
  resolveOne(game);
};

describe("an ability used up is the one that was used: another copy effect's is another ability (rules 602.5c, 607.5)", () => {
  const usable = (game: Game, id: ObjectId, index = 0): string | null =>
    game.canDispatch({ type: "activate-ability", player: A, source: id, abilityIndex: index, targets: [] });

  it("once each turn: Mirage Mirror's as Basking Rootwalla isn't Frilled Sandwalla's, nor a second Rootwalla's (Volrath's ruling)", () => {
    const { game } = table();
    lands(game, "Wastes", 8);
    lands(game, "Forest", 9);
    const mirror = spawn(game, "Mirage Mirror");
    const rootwalla = spawn(game, "Basking Rootwalla", B);
    copying(game, mirror, rootwalla, spawn(game, "Frilled Sandwalla", B));
    expect(nameNow(game, mirror)).toBe("Basking Rootwalla");
    activate(game, mirror, 0, { settle: false });
    expect(usable(game, mirror)).not.toBeNull();
    settle(game);
    expect([nameNow(game, mirror), pt(game, mirror)]).toEqual(["Frilled Sandwalla", { power: 3, toughness: 3 }]);
    expect(usable(game, mirror)).toBeNull();

    const again = spawn(game, "Mirage Mirror");
    copying(game, again, rootwalla, rootwalla);
    activate(game, again, 0, { settle: false });
    expect(usable(game, again)).not.toBeNull();
    settle(game);
    expect(usable(game, again)).toBeNull();
  });

  it("only once (exhaust): as Prowcatcher Specialist, and two turns later as Greasewrench Goblin", () => {
    const { game } = table({ life: 40 });
    lands(game, "Wastes", 2);
    lands(game, "Mountain", 6);
    const mirror = spawn(game, "Mirage Mirror");
    const specialist = spawn(game, "Prowcatcher Specialist", B);
    const goblin = spawn(game, "Greasewrench Goblin", B);
    activate(game, mirror, 0, { targets: [ref(specialist)] });
    activate(game, mirror, 0);
    expect(usable(game, mirror)).not.toBeNull();
    toStep(game, "precombat-main");
    expect(nameNow(game, mirror)).toBe("Mirage Mirror");
    activate(game, mirror, 0, { targets: [ref(goblin)] });
    expect(usable(game, mirror)).toBeNull();
  });

  it("triggers only once each turn: as Welcoming Vampire, then as Morbid Opportunist, which dies with another creature", () => {
    const { game } = table({ life: 40 });
    lands(game, "Wastes", 4);
    lands(game, "Island", 2);
    const mirror = spawn(game, "Mirage Mirror");
    const [giant, other] = [spawn(game, "Hill Giant"), spawn(game, "Hill Giant")];
    copying(game, mirror, spawn(game, "Welcoming Vampire", B), spawn(game, "Morbid Opportunist", B));
    const sprite = toHand(game, "Spellstutter Sprite");
    const before = hand(game).length;
    cast(game, sprite, { settle: false });
    settle(game);
    expect(hand(game)).toHaveLength(before); // the Sprite cast, a card drawn as Welcoming Vampire
    expect(nameNow(game, mirror)).toBe("Morbid Opportunist");
    destroy(game, giant);
    expect(hand(game)).toHaveLength(before + 1);
    // Looking back as it leaves, it's still the ability that has triggered (603.10a).
    game.debugApplyEffect(B, { kind: "destroy-all", filter: { type: "creature", controlledBy: "opponent" } });
    settle(game);
    expect([zone(game, mirror), zone(game, other)]).toEqual(["graveyard", "graveyard"]);
    expect(hand(game)).toHaveLength(before + 1);
  });

  it("each face's own: Wolfbitten Captive's, then Krallenhorde Killer's, but not the Captive's again (its rulings)", () => {
    const { game } = table({ life: 40 });
    lands(game, "Forest", 14);
    const captive = spawn(game, "Wolfbitten Captive");
    activate(game, captive, 0);
    cast(game, toHand(game, "Moonmist"));
    expect(pt(game, captive)).toEqual({ power: 4, toughness: 4 }); // Krallenhorde Killer, 2/2, and +2/+2
    expect(usable(game, captive)).toBeNull();
    activate(game, captive, 0);
    expect(usable(game, captive)).not.toBeNull();
    game.debugApplyEffect(A, { kind: "transform", target: 0 }, [ref(captive)]);
    settle(game);
    expect(pt(game, captive)).toEqual({ power: 7, toughness: 7 });
    expect(usable(game, captive)).not.toBeNull();
  });

  it("its own stays used once it stops being a copy: a creature that was another for the rest of the turn", () => {
    const { game } = table();
    lands(game, "Forest", 4);
    const rootwalla = spawn(game, "Basking Rootwalla");
    activate(game, rootwalla, 0);
    const bears = spawn(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "become-copy", target: 0, of: 1, until: "until-next-end-step" }, [ref(rootwalla), ref(bears)]);
    settle(game);
    expect(nameNow(game, rootwalla)).toBe("Grizzly Bears");
    toStep(game, "end");
    expect(nameNow(game, rootwalla)).toBe("Basking Rootwalla");
    expect(usable(game, rootwalla)).not.toBeNull();
    toStep(game, "precombat-main");
    expect(usable(game, rootwalla)).toBeNull();
  });
});

describe("a card exiled with a permanent is linked to the abilities that exiled it, not to those it copies next (rule 607.5)", () => {
  /** Alice's Mirage Mirror has exiled her Grizzly Bears as bob's Mimic Vat. */
  const exiled = () => {
    const { game, a } = table({ life: 40 });
    lands(game, "Wastes", 8);
    const mirror = spawn(game, "Mirage Mirror");
    const vat = spawn(game, "Mimic Vat", B);
    const bears = spawn(game, "Grizzly Bears");
    activate(game, mirror, 0, { targets: [ref(vat)] });
    pickModes(a, 0);
    destroy(game, bears);
    expect(zone(game, bears)).toBe("exile");
    return { game, mirror, vat, bears };
  };
  const tokens = (game: Game): number => game.battlefield.filter((id) => game.state.objects[id].isToken).length;

  it("as Mimic Vat it still copies the creature it exiled, the same turn", () => {
    const { game, mirror } = exiled();
    activate(game, mirror, 0);
    expect(tokens(game)).toBe(1);
  });

  it("not returned by the Bag of Holding Mirage Mirror is a turn later", () => {
    const { game, mirror, bears } = exiled();
    toStep(game, "precombat-main");
    activate(game, mirror, 0, { targets: [ref(spawn(game, "Bag of Holding", B))] });
    // "{4}, {T}, Sacrifice this artifact: Return all cards exiled with this artifact to their owner's hand."
    activate(game, mirror, 1);
    expect([zone(game, mirror), zone(game, bears)]).toEqual(["graveyard", "exile"]);
  });

  it("nor copied by the Mimic Vat it becomes again", () => {
    const { game, mirror, vat } = exiled();
    toStep(game, "precombat-main");
    activate(game, mirror, 0, { targets: [ref(vat)] });
    activate(game, mirror, 0);
    expect(game.state.objects[mirror].tapped).toBe(true);
    expect(tokens(game)).toBe(0);
  });

  it("nor counted by the next Colfenor's Urn: two on one turn and one on another aren't three", () => {
    const { game, a } = table({ life: 40 });
    lands(game, "Wastes", 2);
    const mirror = spawn(game, "Mirage Mirror");
    const urn = spawn(game, "Colfenor's Urn", B);
    const walls = [1, 2, 3].map(() => spawn(game, "Wall of Stone"));
    pickModes(a, 0); // "Whenever a creature with toughness 4 or greater is put into your graveyard …, you may exile it."
    activate(game, mirror, 0, { targets: [ref(urn)] });
    for (const wall of walls.slice(0, 2)) destroy(game, wall);
    toStep(game, "precombat-main");
    activate(game, mirror, 0, { targets: [ref(urn)] });
    destroy(game, walls[2]);
    expect(walls.map((id) => zone(game, id))).toEqual(["exile", "exile", "exile"]);
    // "At the beginning of the end step, if three or more cards have been exiled with [it], sacrifice it."
    toStep(game, "end");
    settle(game);
    expect([nameNow(game, mirror), zone(game, mirror)]).toEqual(["Colfenor's Urn", "battlefield"]);
  });

  it("while a Mimic Vat that was something else for a while finds its creature again", () => {
    const { game, a } = table({ life: 40 });
    lands(game, "Wastes", 3);
    const vat = spawn(game, "Mimic Vat");
    const bears = spawn(game, "Grizzly Bears");
    pickModes(a, 0);
    destroy(game, bears);
    game.debugApplyEffect(A, { kind: "become-copy", target: 0, of: 1, until: "end-of-turn" }, [ref(vat), ref(spawn(game, "Sol Ring", B))]);
    settle(game);
    expect([nameNow(game, vat), game.state.objects[bears].exiledWith]).toEqual(["Sol Ring", undefined]);
    toStep(game, "precombat-main");
    expect(nameNow(game, vat)).toBe("Mimic Vat");
    activate(game, vat, 0);
    expect(tokens(game)).toBe(1);
  });
});

describe("an ability on the stack still finds what its own text exiled, its source a copy of something by then (rules 113.7a, 607.5)", () => {
  it("two Clues sacrificed: Lazav, Wearer of Faces is a copy of one card exiled with him, then of the other", () => {
    const { game, a } = table({ life: 40 });
    lands(game, "Wastes", 4);
    const lazav = spawn(game, "Lazav, Wearer of Faces");
    const cards = [toGraveyard(game, "Hill Giant"), toGraveyard(game, "Serra Angel")];
    a.declareAttackersFn = () => [{ attacker: lazav, defender: B }];
    // "Whenever Lazav attacks, exile target card from a graveyard, then investigate."
    for (const card of cards) {
      pickTargets(a, card);
      toStep(game, "postcombat-main");
    }
    expect(cards.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    const clues = named(game, "Clue Token");
    expect(clues).toHaveLength(2);
    // "Whenever you sacrifice a Clue, you may have Lazav become a copy of a creature card exiled with him until end of turn."
    pickModes(a, 0);
    const offered: (readonly ObjectId[])[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      offered.push(eligible);
      return [eligible[offered.length - 1]];
    };
    for (const clue of clues) activate(game, clue, 0, { settle: false });
    settle(game);
    expect(offered.map((ids) => [...ids].sort())).toEqual([[...cards].sort(), [...cards].sort()]);
    expect(nameNow(game, lazav)).toBe("Serra Angel");
  });
});

describe("a static ability had as a copy works from when the copy effect gave it (rule 613.7a)", () => {
  it("Mirage Mirror made a Blood Moon after Dryad of the Ilysian Grove entered: nonbasic lands are Mountains alone", () => {
    const { game } = table({ life: 40 });
    lands(game, "Wastes", 2);
    const mirror = spawn(game, "Mirage Mirror");
    const moon = spawn(game, "Blood Moon", B);
    const tundra = spawn(game, "Tundra", B);
    toStep(game, "precombat-main");
    spawn(game, "Dryad of the Ilysian Grove", B);
    expect(subtypes(game, tundra)).toHaveLength(5); // the Dryad's applies after Blood Moon's
    activate(game, mirror, 0, { targets: [ref(moon)] });
    expect(nameNow(game, mirror)).toBe("Blood Moon");
    expect(subtypes(game, tundra)).toEqual(["Mountain"]);
    // Itself again: only the older Blood Moon is left.
    toStep(game, "upkeep", B);
    expect(subtypes(game, tundra)).toHaveLength(5);
  });

  it("what it gives others comes after an older loss of all abilities: a Cryptolith Rite under Humility", () => {
    const { game } = table({ life: 40 });
    lands(game, "Wastes", 2);
    const mirror = spawn(game, "Mirage Mirror");
    const rite = spawn(game, "Cryptolith Rite");
    const bears = spawn(game, "Grizzly Bears");
    const [any] = abilities(game, bears);
    expect(any).toContain("{T}: Add one mana of any color.");
    spawn(game, "Humility", B);
    expect(abilities(game, bears)).toEqual([]);
    activate(game, mirror, 0, { targets: [ref(rite)] });
    expect(abilities(game, bears)[0]).toBe(any);
  });
});

describe("the Forest land Yedora, Grave Gardener makes of a dead creature has a Forest's mana ability (rule 305.6)", () => {
  const planted = () => {
    const { game, b } = table({ life: 40 });
    spawn(game, "Yedora, Grave Gardener", B);
    const bears = spawn(game, "Grizzly Bears", B);
    pickModes(b, 0);
    destroy(game, bears, A);
    expect([types(game, bears), subtypes(game, bears)]).toEqual([["land"], ["Forest"]]);
    return { game, bears };
  };

  it("its controller taps it for {G}, and a Fellwar Stone or an Exotic Orchard across the table could make that", () => {
    const { game, bears } = planted();
    const stone = spawn(game, "Fellwar Stone");
    const orchard = spawn(game, "Exotic Orchard");
    const colors = (id: ObjectId): string[] =>
      game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === id ? [(o.manaColors ?? []).join("")] : []));
    expect([colors(stone), colors(orchard)]).toEqual([["G"], ["G"]]);
    toStep(game, "precombat-main", B);
    expect(abilities(game, bears, B)).toEqual(["{T}: Add {G}."]);
    cast(game, toHand(game, "Llanowar Elves", B), { player: B });
    expect(game.state.objects[bears].tapped).toBe(true);
  });

  it("under Blood Moon it's a Mountain, and taps for {R}", () => {
    const { game, bears } = planted();
    spawn(game, "Blood Moon");
    toStep(game, "precombat-main", B);
    expect(abilities(game, bears, B)).toEqual(["{T}: Add {R}."]);
  });
});

describe("an ability is activated once its costs are paid (rules 602.2b, 601.2i; Illusionist's Bracers' ruling)", () => {
  const wearing = (creature: string) => {
    const t = table();
    const wearer = spawn(t.game, creature);
    const bracers = spawn(t.game, "Illusionist's Bracers");
    lands(t.game, "Wastes", 3);
    activate(t.game, bracers, 0, { targets: [ref(wearer)] });
    expect(t.game.state.objects[bracers].attachedTo).toBe(wearer);
    return { ...t, wearer, bracers };
  };

  it("one that exiles the creature wearing the Bracers isn't copied: Nyx Weaver", () => {
    const { game, a, wearer } = wearing("Nyx Weaver");
    lands(game, "Swamp", 2);
    lands(game, "Forest", 1);
    const [first, second] = [toGraveyard(game, "Sol Ring"), toGraveyard(game, "Mind Stone")];
    pickTargets(a, second); // the copy's new target, were there a copy
    activate(game, wearer, 0, { targets: [ref(first)] });
    expect([zone(game, wearer), zone(game, first), zone(game, second)]).toEqual(["exile", "hand", "graveyard"]);
  });

  it("nor one the Bracers is sacrificed for, one of two artifacts; with two others it is: Sai, Master Thopterist", () => {
    for (const withBracers of [true, false]) {
      const { game, a, wearer, bracers } = wearing("Sai, Master Thopterist");
      lands(game, "Island", 2);
      const others = [spawn(game, "Ornithopter"), spawn(game, "Ornithopter")];
      const paid = withBracers ? [bracers, others[0]] : others;
      a.chooseSacrificesFn = () => paid;
      const before = hand(game).length;
      activate(game, wearer);
      expect(paid.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
      expect(hand(game).length - before).toBe(withBracers ? 1 : 2);
    }
  });

  it("nor does Rings of Brighthearth see the ability it's sacrificed for", () => {
    const { game, a } = table();
    lands(game, "Island", 6);
    const sai = spawn(game, "Sai, Master Thopterist");
    const [rings, thopter] = [spawn(game, "Rings of Brighthearth"), spawn(game, "Ornithopter")];
    a.chooseSacrificesFn = () => [rings, thopter];
    pickModes(a, 0); // yes, pay {2}, were it asked
    const before = hand(game).length;
    activate(game, sai);
    expect([zone(game, rings), hand(game).length - before]).toEqual(["graveyard", 1]);
  });
});

describe("an ability whose source has left the battlefield has that source as it last existed there (rules 113.7a, 608.2b)", () => {
  /** A Grizzly Bears of alice's with Spirit Mantle, protection from creatures. */
  const mantled = () => {
    const t = table();
    const bears = spawn(t.game, "Grizzly Bears");
    auraOn(t.game, "Spirit Mantle", bears, A);
    return { ...t, bears };
  };

  it("a creature token's dies trigger can't target what has protection from creatures", () => {
    const { game, b, bears } = mantled();
    game.debugApplyEffect(B, { kind: "create-token", token: "Devil Token", count: 1 });
    const asked = watchTargets(b, () => [A]); // "When this token dies, it deals 1 damage to any target."
    destroy(game, named(game, "Devil Token", B)[0]);
    expect(asked.asked).toBe(1);
    expect(asked.offered[0]).not.toContain(bears);
    expect(asked.offered[0]).toContain(A);
  });

  it("nor from black, or hexproof from it, where the source was a black token or a Clone that was black", () => {
    const { game, b } = table();
    lands(game, "Island", 4, B);
    const goblin = spawn(game, "Festering Goblin", B);
    const [white, grace, bears] = ["White Knight", "Knight of Grace", "Grizzly Bears"].map((name) => spawn(game, name));
    b.chooseCopyFn = () => goblin;
    toStep(game, "precombat-main", B);
    const clone = toHand(game, "Clone", B);
    cast(game, clone, { player: B });
    game.debugApplyEffect(B, { kind: "create-token-copy", of: 0, count: 1 }, [ref(goblin)]);
    settle(game);
    const token = named(game, "Festering Goblin", B).find((id) => game.state.objects[id].isToken)!;
    // "When this creature dies, target creature gets -1/-1 until end of turn."
    for (const id of [clone, token]) {
      const asked = watchTargets(b, () => [bears]);
      destroy(game, id);
      expect(asked.offered[0]).toContain(bears);
      expect([asked.offered[0].includes(white), asked.offered[0].includes(grace)], id).toEqual([false, false]);
    }
  });

  it("while a permanent that was no creature as it left doesn't become one for being a creature card: an impending Overlord", () => {
    const { game, b, bears } = mantled();
    toStep(game, "precombat-main", B);
    lands(game, "Mountain", 4, B);
    lands(game, "Plains", 2);
    const overlord = toHand(game, "Overlord of the Boilerbilges", B);
    pickTargets(b, bears); // "Whenever this permanent enters or attacks, it deals 4 damage to any target."
    cast(game, overlord, { player: B, via: "impending", settle: false });
    game.advanceUntil(
      (s) => s.objects[overlord].zone === "battlefield" && s.awaiting === null && s.zones.shared.stack.length === 1 && s.priority.holder === A,
    );
    cast(game, toHand(game, "Disenchant"), { targets: [ref(overlord)] });
    expect([zone(game, overlord), zone(game, bears)]).toEqual(["graveyard", "graveyard"]); // 4 damage to a 3/3
  });
});

describe("damage dealt at once is modified as things stood before any of it (rules 510.2, 120.4b)", () => {
  /** Alice, at exactly 30 life, blocks a Hill Giant with the Grizzly Bears that
   * wears Caduceus, Staff of Hermes ("As long as you have 30 or more life,
   * equipped creature gets +5/+5 and has indestructible and 'Prevent all damage
   * that would be dealt to this creature'") while Darksteel Colossus isn't. */
  const attacked = (order: readonly string[]) => {
    const { game, a, b } = table({ life: 40 });
    game.state.players[A].life = 30;
    lands(game, "Plains", 2);
    const bears = spawn(game, "Grizzly Bears");
    activate(game, spawn(game, "Caduceus, Staff of Hermes"), 0, { targets: [ref(bears)] });
    expect(pt(game, bears)).toEqual({ power: 7, toughness: 7 });
    const attackers = order.map((name) => spawn(game, name, B));
    a.declareBlockersFn = () => [{ blocker: bears, attacker: attackers[order.indexOf("Hill Giant")] }];
    b.declareAttackersFn = () => attackers.map((attacker) => ({ attacker, defender: A }));
    toStep(game, "postcombat-main", B);
    return { life: life(game), bears: zone(game, bears) };
  };

  it("the creature's is prevented at 30 life, whatever hits its controller beside it and in whichever order", () => {
    // 30 - 11 + 7 from its lifelink; a 2/2 again, with no damage on it.
    for (const order of [["Hill Giant", "Darksteel Colossus"], ["Darksteel Colossus", "Hill Giant"]]) {
      expect(attacked(order), order.join(", ")).toEqual({ life: 26, bears: "battlefield" });
    }
  });
});

describe("myriad's tokens are exiled together, by one delayed ability (rule 702.116a)", () => {
  it("so Dour Port-Mage draws one card for the two: Blade of Selves at a table of four", () => {
    const { game, a } = table({ players: 4 });
    lands(game, "Wastes", 4);
    spawn(game, "Dour Port-Mage"); // "Whenever one or more other creatures you control leave the battlefield without dying, draw a card."
    const bears = spawn(game, "Grizzly Bears");
    activate(game, spawn(game, "Blade of Selves"), 0, { targets: [ref(bears)] });
    pickModes(a, 0);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.turn.step === "combat-damage" && s.priority.holder === A);
    expect(named(game, "Grizzly Bears")).toHaveLength(3);
    const held = hand(game).length;
    toStep(game, "postcombat-main");
    expect(named(game, "Grizzly Bears")).toEqual([bears]);
    expect(hand(game).length - held).toBe(1);
  });
});

describe("a card Opposition Agent exiled isn't one the searching ability exiled (rule 607.2a, the Agent's rulings)", () => {
  /** Bob searches with `name` as it enters, alice's Opposition Agent out, and
   * finds Mind Stone, which is exiled for alice to play. */
  const found = (name: string) => {
    const { game, a, b } = table({ life: 40 });
    spawn(game, "Opposition Agent");
    lands(game, "Mountain", 10, B);
    toStep(game, "precombat-main", B);
    const stone = toLibrary(game, "Mind Stone", B);
    a.standInFn = (player) => {
      if (player !== B) return undefined;
      const stand = new ScriptedController(player);
      stand.chooseFromZoneFn = () => [stone];
      return stand;
    };
    b.chooseModesFn = () => [0]; // yes, search; yes, put the exiled card into its owner's hand
    const searcher = toHand(game, name, B);
    cast(game, searcher, { player: B });
    expect(zone(game, stone)).toBe("exile");
    expect(game.state.objects[stone].playPermission?.player).toBe(A);
    return { game, stone, searcher };
  };

  it("Hoarding Dragon doesn't give it back when it dies", () => {
    const { game, stone, searcher } = found("Hoarding Dragon");
    destroy(game, searcher, A);
    expect([zone(game, searcher), zone(game, stone)]).toEqual(["graveyard", "exile"]);
  });

  it("nor Skyship Weatherlight for {4}", () => {
    const { game, stone, searcher } = found("Skyship Weatherlight");
    activate(game, searcher, 0, { player: B });
    expect(game.state.objects[searcher].tapped).toBe(true);
    expect(zone(game, stone)).toBe("exile");
  });
});

describe("a copy of itself made twice is made once for each trigger, one after the other (rule 603.2d)", () => {
  it("Vaultborn Tyrant under Teysa Karlov: the second token isn't there yet as the first enters", () => {
    const { game } = table();
    spawn(game, "Teysa Karlov");
    const tyrant = spawn(game, "Vaultborn Tyrant");
    const cards = hand(game).length;
    destroy(game, tyrant);
    const tokens = named(game, "Vaultborn Tyrant").filter((id) => zone(game, id) === "battlefield");
    expect(tokens.map((id) => pt(game, id).power)).toEqual([6, 6]);
    // The first hears itself; the second is heard by itself and the first.
    expect({ life: life(game) - 20, drawn: hand(game).length - cards }).toEqual({ life: 9, drawn: 3 });
  });
});

describe("a copied Room spell is a Room of both halves, the one that was cast unlocked as it enters (rules 709.5b, 709.5d; the Rooms' ruling)", () => {
  /** Alice casts the left half of `room` and copies it with Lithoform Engine's
   * {4} ability: the card and the token. */
  const copied = (room: string, before?: (game: Game) => void) => {
    const { game, a } = table();
    for (const land of ["Swamp", "Island", "Wastes"]) lands(game, land, 5);
    const engine = spawn(game, "Lithoform Engine");
    before?.(game);
    a.chooseTargetsFn = (_view, _name, _specs, legal) => legal.map((slot) => slot[0] ?? null);
    const card = toHand(game, room);
    cast(game, card, { face: 1, settle: false });
    activate(game, engine, 2, { targets: [ref(card)] });
    const token = game.battlefield.find((id) => game.state.objects[id].isToken)!;
    return { game, card, token };
  };

  it("the token has the other door to unlock too: Unholy Annex", () => {
    const { game, card, token } = copied("Unholy Annex // Ritual Chamber");
    expect(game.state.objects[token].doors).toEqual({ left: true, right: false });
    const doors = game.legalActions(A).flatMap((o) => (o.kind === "unlock-door" ? [o.permanent] : []));
    expect(doors).toEqual(expect.arrayContaining([card, token]));
    lands(game, "Swamp", 5);
    game.dispatch({ type: "unlock-door", player: A, permanent: token, door: "right" });
    settle(game);
    expect(game.state.objects[token].doors).toEqual({ left: true, right: true });
  });

  it("and \"when you unlock this door\" triggers for it as well: Bottomless Pool", () => {
    let bobs: ObjectId[] = [];
    const { game } = copied("Bottomless Pool // Locker Room", (g) => {
      bobs = [spawn(g, "Serra Angel", B), spawn(g, "Savannah Lions", B)];
    });
    expect(bobs.map((id) => zone(game, id))).toEqual(["hand", "hand"]);
  });
});

describe("a copied spell's \"exiled with it\" is what the original's delve exiled (rules 707.10, 607.2q)", () => {
  /** Alice casts `name` with Reflections of Littjara out, its type chosen,
   * delving `cards`: the card and the token its copy becomes. */
  const delved = (name: string, type: string, cards: readonly string[], land: string) => {
    const t = table({ life: 40 });
    const { game } = t;
    game.state.objects[spawn(game, "Reflections of Littjara")].chosenCreatureType = type;
    lands(game, land, 6);
    const exiled = cards.map((card) => toGraveyard(game, card));
    const card = toHand(game, name);
    cast(game, card, { delve: exiled });
    const token = named(game, name, A).find((id) => game.state.objects[id].isToken)!;
    return { ...t, card, token, exiled };
  };

  it("Murktide Regent's token has a counter for each too", () => {
    const { game, card, token } = delved("Murktide Regent", "Dragon", ["Shock", "Shock", "Shock"], "Island");
    expect([counters(game, card), counters(game, token)]).toEqual([3, 3]);
  });

  it("Soulflayer's token has the keywords of the creature cards", () => {
    const { game, card, token } = delved("Soulflayer", "Demon", ["Serra Angel", "Shock"], "Swamp");
    for (const id of [card, token]) {
      expect(["flying", "vigilance", "haste"].filter((k) => keywords(game, id).has(k)), id).toEqual(["flying", "vigilance"]);
    }
  });

  it("Ethereal Forager's token returns one of them", () => {
    const { game, a, token, exiled } = delved("Ethereal Forager", "Elemental", ["Shock", "Opt"], "Island");
    const picked = pickFromZone(a, exiled[1]);
    toStep(game, "upkeep", B);
    toStep(game, "precombat-main");
    a.declareAttackersFn = () => [{ attacker: token, defender: B }];
    toStep(game, "postcombat-main");
    expect([...picked.offered].sort()).toEqual([...exiled].sort());
    expect(exiled.map((id) => zone(game, id))).toEqual(["exile", "hand"]);
  });
});

describe("\"choose one that hasn't been chosen\" of an ability of a copy starts afresh with the next copy effect (rule 607.5)", () => {
  it("Mirage Mirror as Three Bowls of Porridge, on two turns; the Bowls itself has had that mode", () => {
    const { game } = table({ life: 40 });
    lands(game, "Wastes", 4);
    const mirror = spawn(game, "Mirage Mirror");
    const bowls = spawn(game, "Three Bowls of Porridge");
    const wall = spawn(game, "Wall of Stone", B);
    const dealTwo = (id: ObjectId): string | null =>
      game.canDispatch({ type: "activate-ability", player: A, source: id, abilityIndex: 0, targets: [ref(wall)], modes: [0] });
    activate(game, bowls, 0, { targets: [ref(wall)], modes: [0] });
    toStep(game, "precombat-main");
    expect(dealTwo(bowls)).not.toBeNull();
    for (const turn of [1, 2]) {
      activate(game, mirror, 0, { targets: [ref(bowls)] });
      expect(nameNow(game, mirror)).toBe("Three Bowls of Porridge");
      expect(dealTwo(mirror), `turn ${turn}`).toBeNull();
      activate(game, mirror, 0, { targets: [ref(wall)], modes: [0] });
      toStep(game, "precombat-main");
    }
  });
});
