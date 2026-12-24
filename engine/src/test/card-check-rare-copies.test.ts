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
  A, B, C, activate, cast, checkStateBased, controller, counters, destroy, enter, hand, keywords, lands, life, named,
  nextTurn, pickModes, pickTargets, pt, ref, settle, spawn, subtypes, table, toHand, toLibrary, tokensNamed, types,
  zone, toGraveyard,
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

/** Alice blinks `id` with Flicker of Fate, over what is on the stack, and everything resolves. */
const flicker = (game: Game, id: ObjectId): void => {
  lands(game, "Plains", 2);
  cast(game, toHand(game, "Flicker of Fate"), { targets: [ref(id)] });
};

describe("Renewed Solidarity: for each token you control of the chosen type that entered this turn", () => {
  // Rules 113.7a, 608.2h, 607.2d: the type chosen for the enchantment whose ability it is.
  it("blinked with its end step ability waiting, another type chosen, still copies the Saproling", () => {
    const { game, a } = table();
    a.chooseCreatureTypeFn = () => "Saproling";
    const solidarity = toHand(game, "Renewed Solidarity");
    lands(game, "Plains", 3);
    cast(game, solidarity);
    game.debugApplyEffect(A, { kind: "create-token", token: "Saproling Token", count: 1 }, []);
    settle(game);
    game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    a.chooseCreatureTypeFn = () => "Elf";
    flicker(game, solidarity);
    expect(game.state.objects[solidarity].chosenCreatureType).toBe("Elf");
    expect(tokensNamed(game, "Saproling Token", A)).toBe(2);
  });

  it("Icon of Ancestry blinked over its ability looks for the type it had, From the Rubble returns one of it", () => {
    for (const [name, found] of [["Icon of Ancestry", "hand"], ["From the Rubble", "battlefield"]] as const) {
      const { game, a } = table();
      const source = choosing(game, name, "Goblin");
      const goblin = name === "Icon of Ancestry" ? toLibrary(game, "Raging Goblin") : toGraveyard(game, "Raging Goblin");
      a.chooseFromZoneFn = (_view: unknown, eligible: readonly ObjectId[]) => eligible.slice(0, 1);
      pickTargets(a, goblin);
      a.chooseCreatureTypeFn = () => "Elf";
      if (name === "Icon of Ancestry") {
        lands(game, "Wastes", 3);
        activate(game, source, 0, { settle: false });
        game.debugApplyEffect(A, { kind: "flicker", target: 0 } as never, [ref(source)]);
        settle(game);
      } else {
        game.advanceUntil((s) => s.turn.step === "end" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
        flicker(game, source);
      }
      expect(game.state.objects[source].chosenCreatureType, name).toBe("Elf");
      expect(zone(game, goblin), name).toBe(found);
    }
  });
});

const pass = (game: Game, player = A): void => game.dispatch({ type: "pass-priority", player });
const refs = (ids: readonly any[]) => ids.map((id) => ref(id));

describe("Run Away Together", () => {
  // "If one of the two target creatures becomes an illegal target, Run Away Together can still determine its controller only to check whether
  // the other creature is a legal target. If the illegal target has left the battlefield, use its last known information. If the other
  // creature is still a legal target, it's returned to its owner's hand." (The rulings; rules 400.7, 608.2b.) `controllerNow` in
  // `targetLegality` reads the new object the card is by then.

  /** Alice's spell aimed at a Grizzly Bears she controls and at bob's Hill Giant; in response bob's Eldrazi Displacer exiles the Bears and
   * returns it "under its owner's control". Where the Giant is once the spell is done. */
  const giantAfter = (bearsOwner: typeof A | typeof B): string => {
    const { game } = table();
    lands(game, "Island", 2);
    lands(game, "Wastes", 3, B);
    const bears = spawn(game, "Grizzly Bears", bearsOwner);
    const giant = spawn(game, "Hill Giant", B);
    const displacer = spawn(game, "Eldrazi Displacer", B);
    if (bearsOwner === B) game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bears)]);
    expect(controller(game, bears)).toBe(A);
    cast(game, toHand(game, "Run Away Together"), { targets: refs([bears, giant]), settle: false });
    pass(game, A);
    activate(game, displacer, 0, { player: B, targets: [ref(bears)], settle: false });
    settle(game);
    expect([zone(game, bears), controller(game, bears)]).toEqual(["battlefield", bearsOwner]);
    return zone(game, giant);
  };

  it("Run Away Together: a target back as a new object, its owner's, was the other player's as it last existed, so the other one returns", () => {
    expect(giantAfter(A)).toBe("hand"); // the board is right: alice's own Bears, blinked
    expect(giantAfter(B)).toBe("hand");
  });

  it("Incriminate: two creatures of bob's, one of them alice's own card that left in response: bob still sacrifices the other", () => {
    for (const leaves of ["flicker", "destroy"]) {
      const { game } = table();
      lands(game, "Swamp", 2);
      const bears = spawn(game, "Grizzly Bears");
      const giant = spawn(game, "Hill Giant", B);
      game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bears)]);
      cast(game, toHand(game, "Incriminate"), { targets: refs([bears, giant]), settle: false });
      game.debugApplyEffect(A, { kind: leaves, target: 0 } as never, [ref(bears)]);
      settle(game);
      expect([zone(game, bears), zone(game, giant)]).toEqual([leaves === "flicker" ? "battlefield" : "graveyard", "graveyard"]);
    }
  });
});

const effect = (game: Game, player: typeof A, spec: any, targets: any[] = []): void => {
  game.debugApplyEffect(player, spec, targets);
  checkStateBased(game);
  settle(game);
};
/** Where every object of that name is. */
const where = (game: Game, name: string): string[] => Object.values(game.state.objects).filter((o) => o.cardName === name).map((o) => o.zone);

describe("a creature that began as a token, with a card mutated onto or under it, exiled and returned (rules 730.3, 730.3c)", () => {
  /** Alice's Bear token with her Glowstone Recluse merged with it, on top or underneath. */
  const merged = (onTop: boolean) => {
    const t = table();
    effect(t.game, A, { kind: "create-token", token: "Bear Token", count: 1 });
    const [bear] = named(t.game, "Bear Token", A);
    lands(t.game, "Forest", 4);
    pickModes(t.a, onTop ? 0 : 1);
    cast(t.game, toHand(t.game, "Glowstone Recluse"), { overload: true, targets: [ref(bear)] } as any);
    return { ...t, bear };
  };

  for (const [name, land, n] of [["Cloudshift", "Plains", 1], ["Ephemerate", "Plains", 1], ["Essence Flux", "Island", 1]] as const) {
    for (const onTop of [true, false]) {
      it(`${name}: "return that card to the battlefield" — the card that was ${onTop ? "on top of" : "under"} the token comes back`, () => {
        const { game, bear } = merged(onTop);
        lands(game, land, n);
        cast(game, toHand(game, name), { targets: [ref(bear)] });
        expect(where(game, "Glowstone Recluse")).toEqual(["battlefield"]);
        expect(where(game, "Bear Token")).toEqual([]);
      });
    }
  }

  it("Eerie Interlude: \"return those cards to the battlefield\" — the card that was on top of the token comes back at the end step", () => {
    const { game, bear } = merged(true);
    lands(game, "Plains", 3);
    cast(game, toHand(game, "Eerie Interlude"), { targets: [ref(bear)] });
    expect(where(game, "Glowstone Recluse")).toEqual(["exile"]);
    nextTurn(game);
    expect(where(game, "Glowstone Recluse")).toEqual(["battlefield"]);
  });
});

/** Lands for anything these tests cast. */
const mana = (game: Game, player = A, n = 4): void => {
  for (const land of ["Mountain", "Plains", "Island", "Swamp"]) lands(game, land, n, player);
};
const chooseSource = (seat: Seat, id: string): { offered: readonly string[] } => {
  const seen = { offered: [] as readonly string[] };
  seat.choosePermanentsFn = (_view, eligible) => {
    seen.offered = [...eligible];
    return eligible.includes(id as never) ? [id as never] : [eligible[0]];
  };
  return seen;
};
const takes = (game: Game, by: typeof A, id: string): void =>
  game.debugApplyEffect(by, { kind: "gain-control", target: 0 } as never, [ref(id as never)]);

describe("Deflecting Palm: the source chosen has left (rule 609.7a)", () => {
  it("\"the next time a source of your choice would deal damage\": a permanent chosen, then sacrificed for its ability (rule 609.7a)", () => {
    const { game, a } = table();
    mana(game);
    const fanatic = spawn(game, "Mogg Fanatic", B);
    chooseSource(a, fanatic);
    cast(game, toHand(game, "Deflecting Palm"));
    pass(game);
    activate(game, fanatic, 0, { player: B, targets: [ref(A)] });
    expect([life(game, A), life(game, B)]).toEqual([20, 19]);
  });

  it("\"the next time a source of your choice would deal damage\": a creature chosen, then its dies trigger (rule 609.7a)", () => {
    const { game, a, b } = table();
    mana(game);
    const fiend = spawn(game, "Footlight Fiend", B);
    chooseSource(a, fiend);
    cast(game, toHand(game, "Deflecting Palm"));
    pickTargets(b, A);
    destroy(game, fiend, A);
    expect([life(game, A), life(game, B)]).toEqual([20, 19]);
  });

  it("Circle of Protection: Red has it too, and one back as a new object is another source", () => {
    const { game, a } = table();
    mana(game);
    const circle = spawn(game, "Circle of Protection: Red");
    const fanatic = spawn(game, "Mogg Fanatic", B);
    chooseSource(a, fanatic);
    activate(game, circle);
    game.debugApplyEffect(B, { kind: "flicker", target: 0 } as never, [ref(fanatic)]);
    pass(game);
    activate(game, fanatic, 0, { player: B, targets: [ref(A)] });
    expect(life(game, A)).toBe(19);

    const other = spawn(game, "Mogg Fanatic", B);
    chooseSource(a, other);
    activate(game, circle);
    if (game.state.priority.holder === A) pass(game);
    activate(game, other, 0, { player: B, targets: [ref(A)] });
    expect(life(game, A)).toBe(19);
  });
});

describe("Deflecting Palm: the controller of a source that has left (rule 608.2h)", () => {
  it("\"to that source's controller\": who last controlled one that has left, not its owner (rule 608.2h)", () => {
    const { game, a } = table({ players: 3 });
    mana(game);
    // Carol's, taken by bob, who sacrifices it.
    const fanatic = spawn(game, "Mogg Fanatic", C);
    takes(game, B, fanatic);
    pass(game);
    activate(game, fanatic, 0, { player: B, targets: [ref(A)], settle: false });
    pass(game, B);
    pass(game, C);
    chooseSource(a, fanatic);
    cast(game, toHand(game, "Deflecting Palm"));
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([20, 19, 20]);
  });

  it("so do Honorable Passage, New Way Forward, Eye for an Eye and Comeuppance", () => {
    for (const [name, by, n] of [
      ["Honorable Passage", "Mogg Fanatic", 1], ["New Way Forward", "Mogg Fanatic", 1], ["Eye for an Eye", "Mogg Fanatic", 1],
      ["Comeuppance", "Aeolipile", 2],
    ] as const) {
      const { game, a } = table({ players: 3 });
      mana(game, A, 6);
      lands(game, "Wastes", 1, B);
      const source = spawn(game, by, C);
      takes(game, B, source);
      pass(game);
      activate(game, source, 0, { player: B, targets: [ref(A)], settle: false });
      pass(game, B);
      pass(game, C);
      chooseSource(a, source);
      cast(game, toHand(game, name), name === "Honorable Passage" ? { targets: [ref(A)] } : {});
      expect([life(game, B), life(game, C)], name).toEqual([20 - n, 20]);
    }
  });

  it("Swans of Bryn Argoll: \"the source's controller draws cards\" is who last controlled it", () => {
    const { game } = table({ players: 3 });
    const swans = spawn(game, "Swans of Bryn Argoll");
    const fanatic = spawn(game, "Mogg Fanatic", C);
    takes(game, B, fanatic);
    pass(game);
    const before = [hand(game, B).length, hand(game, C).length];
    activate(game, fanatic, 0, { player: B, targets: [ref(swans)] });
    expect([hand(game, B).length, hand(game, C).length]).toEqual([before[0] + 1, before[1]]);
  });
});

describe("Deflecting Palm: a source that has ceased to exist (rule 609.7a)", () => {
  it("\"a source of your choice\": a token that has died, its trigger on the stack (rule 609.7a)", () => {
    const { game, a, b } = table();
    mana(game);
    // "When this token dies, it deals 1 damage to any target."
    game.debugApplyEffect(B, { kind: "create-token", token: "Devil Token", count: 1 } as never, []);
    const devil = named(game, "Devil Token", B)[0];
    pickTargets(b, A);
    game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(devil)]);
    checkStateBased(game);
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder === A && s.awaiting === null);
    const seen = chooseSource(a, devil);
    cast(game, toHand(game, "Deflecting Palm"), { settle: false });
    settle(game);
    expect(seen.offered).toContain(devil);
    expect([life(game, A), life(game, B)]).toEqual([20, 19]);
  });

  it("Circle of Protection: Red asks about it as the red source it was, Circle of Protection: White doesn't", () => {
    for (const [name, offered] of [["Circle of Protection: Red", true], ["Circle of Protection: White", false]] as const) {
      const { game, a, b } = table();
      mana(game);
      const circle = spawn(game, name);
      spawn(game, "Savannah Lions", B);
      game.debugApplyEffect(B, { kind: "create-token", token: "Devil Token", count: 1 } as never, []);
      const devil = named(game, "Devil Token", B)[0];
      pickTargets(b, A);
      game.debugApplyEffect(A, { kind: "destroy", target: 0 }, [ref(devil)]);
      checkStateBased(game);
      game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder === A && s.awaiting === null);
      const seen = chooseSource(a, devil);
      activate(game, circle, 0, { settle: false });
      settle(game);
      expect(seen.offered.includes(devil), name).toBe(offered);
      expect(life(game, A), name).toBe(offered ? 20 : 19);
    }
  });
});
