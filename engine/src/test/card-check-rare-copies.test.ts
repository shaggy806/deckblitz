/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about rare slips of copies, faces and last known information.
 */
import { describe, expect, it } from "vitest";

import { effectiveColors } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { nameOf } from "../state.js";
import {
  A, B, activate, cast, checkStateBased, counters, enter, hand, keywords, lands, named, pickModes, pickTargets, pt, ref,
  settle, spawn, subtypes, table, toHand, types, zone,
} from "./harness.js";

/** `copier` cast (its lands are the test's) as a copy of `of`. */
const copyOf = (game: Game, a: any, copier: string, of: any, opts: any = {}): any => {
  a.chooseCopyFn = () => of;
  const id = toHand(game, copier);
  cast(game, id, opts);
  expect(zone(game, id)).toBe("battlefield");
  return id;
};
const kickedOffers = (game: Game, card: any): number =>
  game.legalActions(A).filter((x: any) => x.kind === "cast-spell" && x.card === card && x.kicked === true).length;

describe("a copy effect's exceptions, once the permanent is turned face down (rules 613.2a-b, 708.2a, Ixidron's ruling)", () => {
  it("Mockingbird: turned face down by Ixidron it is a 2/2 with no flying and no creature type", () => {
    const { game, a } = table();
    lands(game, "Island", 8);
    const elves = spawn(game, "Llanowar Elves");
    const mock = copyOf(game, a, "Mockingbird", elves, { x: 1 });
    expect([...keywords(game, mock)]).toEqual(["flying"]);
    expect(subtypes(game, mock)).toEqual(["Elf", "Druid", "Bird"]);
    cast(game, toHand(game, "Ixidron"));
    expect(pt(game, mock)).toEqual({ power: 2, toughness: 2 });
    expect(subtypes(game, elves)).toEqual([]);
    expect({ keywords: [...keywords(game, mock)], subtypes: subtypes(game, mock) }).toEqual({ keywords: [], subtypes: [] });
  });

  it("Phantasmal Image: turned face down it has lost 'When this creature becomes the target of a spell or ability, sacrifice it'", () => {
    const { game, a } = table();
    lands(game, "Island", 7);
    lands(game, "Forest", 1);
    const bears = spawn(game, "Grizzly Bears");
    const image = copyOf(game, a, "Phantasmal Image", bears);
    cast(game, toHand(game, "Ixidron"));
    cast(game, toHand(game, "Giant Growth"), { targets: [ref(image)] });
    expect(zone(game, image)).toBe("battlefield");
  });

  it("Sakashima of a Thousand Faces: a copy of a creature turned face down no longer keeps the legend rule off", () => {
    const { game, a } = table();
    lands(game, "Island", 8);
    const bears = spawn(game, "Grizzly Bears");
    const sakashima = copyOf(game, a, "Sakashima of a Thousand Faces", bears);
    const dogs = [spawn(game, "Isamaru, Hound of Konda"), spawn(game, "Isamaru, Hound of Konda")];
    checkStateBased(game);
    settle(game);
    expect(dogs.map((d) => zone(game, d))).toEqual(["battlefield", "battlefield"]);
    cast(game, toHand(game, "Cyber Conversion"), { targets: [ref(sakashima)] });
    expect(game.state.objects[sakashima].faceDown).toBeDefined();
    expect(dogs.filter((d) => zone(game, d) === "battlefield")).toHaveLength(1);
  });

  // Rules 708.8, 708.10: face up its copiable values are its own again, or those of what it has become a copy of meanwhile.
  it("Mockingbird: turned face up again it is the Bird it was, or the copy it became while face down", () => {
    const { game, a } = table();
    lands(game, "Island", 1);
    const mock = copyOf(game, a, "Mockingbird", spawn(game, "Llanowar Elves"), { x: 1 });
    const giant = spawn(game, "Hill Giant");
    const apply = (effect: object, ...targets: ObjectId[]): void => game.debugApplyEffect(A, effect as never, targets.map((id) => ref(id)));
    apply({ kind: "turn-face-down", target: 0 }, mock);
    expect(subtypes(game, mock)).toEqual([]);
    apply({ kind: "turn-face-up", target: 0 }, mock);
    expect([pt(game, mock), [...keywords(game, mock)], subtypes(game, mock)]).toEqual([{ power: 1, toughness: 1 }, ["flying"], ["Elf", "Druid", "Bird"]]);
    apply({ kind: "turn-face-down", target: 0 }, mock);
    apply({ kind: "become-copy", target: 0, of: 1, exceptions: { addSubtypes: ["Bird"] } }, mock, giant);
    expect([pt(game, mock), subtypes(game, mock)]).toEqual([{ power: 2, toughness: 2 }, []]);
    apply({ kind: "turn-face-up", target: 0 }, mock);
    expect([pt(game, mock), [...keywords(game, mock)], subtypes(game, mock)]).toEqual([{ power: 3, toughness: 3 }, [], ["Giant", "Bird"]]);
  });
});

describe("a copy effect's exceptions, once the permanent is a basic Forest (rule 305.7: 'any copiable effects affecting that land')", () => {
  it("Sakashima of a Thousand Faces: a copy under Song of the Dryads has lost her ability, so the legend rule sees both Krenkos", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    lands(game, "Forest", 3);
    const krenko = spawn(game, "Krenko, Mob Boss");
    const sakashima = copyOf(game, a, "Sakashima of a Thousand Faces", krenko);
    expect(zone(game, krenko)).toBe("battlefield");
    cast(game, toHand(game, "Song of the Dryads"), { targets: [ref(sakashima)] });
    expect([krenko, sakashima].filter((id) => zone(game, id) === "battlefield")).toHaveLength(1);
  });

  it("Thespian's Stage: a copy of another land under Blood Moon has lost \"this ability\" too", () => {
    const { game } = table();
    lands(game, "Island", 4);
    const stage = spawn(game, "Thespian's Stage");
    const copies = (): number => game.legalActions(A).filter((x) => x.kind === "activate-ability" && x.source === stage && x.text.includes("copy")).length;
    activate(game, stage, 1, { targets: [ref(spawn(game, "Temple of Mystery"))] });
    game.state.objects[stage].tapped = false;
    expect(copies()).toBeGreaterThan(0);
    spawn(game, "Blood Moon");
    expect(copies()).toBe(0);
  });
});

describe("a copy effect's exceptions, once a creature has mutated on top (rule 730.2a)", () => {
  it("Chameleon, Master of Disguise: with Gemrazer on top of it the permanent is named Gemrazer", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    lands(game, "Forest", 3);
    const krenko = spawn(game, "Krenko, Mob Boss");
    const chameleon = copyOf(game, a, "Chameleon, Master of Disguise", krenko);
    cast(game, toHand(game, "Gemrazer"), { overload: true, targets: [ref(chameleon)] } as any);
    expect(subtypes(game, chameleon)).toEqual(["Beast"]);
    expect(nameOf(game.state.objects[chameleon])).toBe("Gemrazer");
  });

  it("Mockingbird: with Gemrazer on top of it the permanent is a Beast, not a Bird", () => {
    const { game, a } = table();
    lands(game, "Island", 3);
    lands(game, "Forest", 3);
    const bears = spawn(game, "Grizzly Bears");
    const mock = copyOf(game, a, "Mockingbird", bears, { x: 2 });
    cast(game, toHand(game, "Gemrazer"), { overload: true, targets: [ref(mock)] } as any);
    expect(pt(game, mock)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, mock).has("flying")).toBe(true);
    expect(subtypes(game, mock)).toEqual(["Beast"]);
  });

  it("Quicksilver Gargantuan: with Gemrazer on top of it the permanent is a 4/4; with Gemrazer under it still a 7/7", () => {
    for (const [onTop, size] of [[true, 4], [false, 7]] as const) {
      const { game, a } = table();
      lands(game, "Island", 7);
      lands(game, "Forest", 3);
      const gargantuan = copyOf(game, a, "Quicksilver Gargantuan", spawn(game, "Grizzly Bears"));
      pickModes(a, onTop ? 0 : 1);
      cast(game, toHand(game, "Gemrazer"), { overload: true, targets: [ref(gargantuan)] } as any);
      expect(pt(game, gargantuan)).toEqual({ power: size, toughness: size });
    }
  });
});

describe("a permanent that can't have counters put on it", () => {
  it("Spark Double: as a copy of Tatterkite, which can't have counters put on it, it enters without one", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    const double = copyOf(game, a, "Spark Double", spawn(game, "Tatterkite"));
    expect(counters(game, double)).toBe(0);
  });

  it("Tatterkite and Melira's Keepers enter without Grumgully's +1/+1 counter, a Grizzly Bears with it", () => {
    const { game } = table();
    spawn(game, "Grumgully, the Generous");
    for (const [name, n] of [["Tatterkite", 0], ["Melira's Keepers", 0], ["Grizzly Bears", 1]] as const) {
      expect(counters(game, enter(game, name)), name).toBe(n);
    }
  });
});

/** `name` on alice's battlefield, with this creature type chosen for it. */
const choosing = (game: Game, name: string, type: string): ObjectId => {
  const id = spawn(game, name);
  game.state.objects[id].chosenCreatureType = type;
  return id;
};

const castable = (game: Game, card: ObjectId): boolean =>
  game.legalActions(A).some((offer) => offer.kind === "cast-spell" && offer.card === card);

describe("Maskwood Nexus: the same is true for creature spells you control", () => {
  // Cast face down, a card is a 2/2 creature spell with no subtypes of its own (rules 702.37c, 708.4), its

  // copiable values and no more (708.2): what applies to the creature spells you control applies to it, as it does
  // to a face-down creature on the battlefield. `outsideLayerFour` passes over whatever is face down.
  it("a creature spell cast face down is every creature type (Chronicle of Victory draws for it)", () => {
    const { game } = table();
    spawn(game, "Maskwood Nexus");
    choosing(game, "Chronicle of Victory", "Elf");
    lands(game, "Forest", 5);
    const before = hand(game).length;

    // Face up, right today: Grizzly Bears is an Elf spell too, and draws the card.
    cast(game, toHand(game, "Grizzly Bears"));
    expect(hand(game)).toHaveLength(before + 1);

    const hydra = toHand(game, "Hooded Hydra");
    cast(game, hydra, { via: "face-down", settle: false });
    expect(types(game, hydra)).toEqual(["creature"]);
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null && s.pendingTriggers.length === 0);
    expect(zone(game, hydra)).toBe("battlefield");
    expect(hand(game)).toHaveLength(before + 2);
  });

  it("Herald's Horn takes {1} off it, and Painter's Servant's color is its too", () => {
    const { game } = table();
    spawn(game, "Maskwood Nexus");
    choosing(game, "Herald's Horn", "Elf");
    spawn(game, "Painter's Servant", B);
    game.state.objects[named(game, "Painter's Servant", B)[0]].chosenOnEnter = "U";
    lands(game, "Forest", 2);
    const hydra = toHand(game, "Hooded Hydra");
    cast(game, hydra, { via: "face-down", settle: false });
    expect([...effectiveColors(game.state, game.registry, game.state.objects[hydra])]).toEqual(["U"]);
  });
});

describe("Maskwood Nexus: a creature card that isn't yours", () => {
  // The card is on the stack, under its caster's control, before its cost is worked out (rules 601.2a, 601.2f), so
  // Hill Giant is a creature spell alice controls and an Elf. `reachingCostModifications` asks the card still in
  // exile, where `outsideReaches` goes by its owner.
  it("another player's creature card is every creature type as its cost is worked out (Herald's Horn)", () => {
    const { game, a } = table();
    spawn(game, "Maskwood Nexus");
    choosing(game, "Herald's Horn", "Elf");
    const theirs = spawn(game, "Hill Giant", B);
    pickTargets(a, theirs);
    enter(game, "Hostage Taker");
    expect(zone(game, theirs)).toBe("exile");
    lands(game, "Mountain", 3);

    // Her own, right today: {3}{R} less the Horn's {1}, off three Mountains.
    expect(castable(game, toHand(game, "Hill Giant")), "her own Hill Giant").toBe(true);
    expect(castable(game, theirs), "the one she took").toBe(true);
  });
});
