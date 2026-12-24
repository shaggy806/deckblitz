import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A, B, activate, cast, checkStateBased, counters, enter, graveyard, hand, keywords, lands, life, loyalty, named, nextTurn, pickFromZone, pickModes, pickPermanents,
  pickTargets, pt, ref, settle, spawn, table, toGraveyard, toHand, tokensNamed, zone,
} from "./harness.js";

/**
 * More of costs and payments: faults found when the most played cards were read
 * against their official text and rulings (2026-12-23 and 24).
 */
type ActivationOffer = Extract<LegalAction, { kind: "activate-ability" }>;
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
const activationsOf = (game: Game, source: ObjectId, index: number, player: PlayerId = A): ActivationOffer[] =>
  game.legalActions(player).filter((o): o is ActivationOffer => o.kind === "activate-ability" && o.source === source && o.abilityIndex === index);
/** Each X that ability `index` of `source` is offered at, as the client lists them. */
const offeredX = (game: Game, source: ObjectId, index: number): number[] => [
  ...new Set(
    activationsOf(game, source, index).flatMap(({ xCost }) =>
      xCost === undefined ? [] : Array.from({ length: xCost.maxX - (xCost.minX ?? 0) + 1 }, (_, i) => (xCost.minX ?? 0) + i),
    ),
  ),
];
/** The ways to cast `card` that `player` is offered now. */
const castsOf = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);
const costsOf = (game: Game, card: ObjectId): string[] => castsOf(game, card).map((o) => o.manaCost ?? "").sort();
const pool = (game: Game, player: PlayerId = A): string => game.state.players[player].manaPool.map((unit) => unit.type.repeat(unit.count ?? 1)).sort().join("");
const isTapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped;
const tappedOf = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => isTapped(game, id)).length;
const bare = (): Game => table({ openingHandSize: 0, life: 40 }).game;
/** `name`, put onto the battlefield under `player` attached to `host` (no cast to pay for). */
const auraOn = (game: Game, name: string, host: ObjectId, player: PlayerId): ObjectId => {
  const id = toHand(game, name, player);
  game.debugApplyEffect(player, { kind: "put-onto-battlefield", target: 1, attachedTo: 0 }, [ref(host), ref(id)]);
  checkStateBased(game);
  settle(game);
  expect(game.state.objects[id].attachedTo).toBe(host);
  return id;
};

describe("an X that what pays the cost fixes (rules 107.3a, 601.2b)", () => {
  it('Osgir, the Reconstructor: "Exile an artifact card with mana value X" is offered at each X there is a card for', () => {
    const { game } = table();
    const osgir = spawn(game, "Osgir, the Reconstructor");
    lands(game, "Wastes", 3);
    expect(offeredX(game, osgir, 1)).toEqual([]);
    toGraveyard(game, "Grizzly Bears");
    expect(offeredX(game, osgir, 1)).toEqual([]);
    const ring = toGraveyard(game, "Sol Ring");
    expect(offeredX(game, osgir, 1)).toEqual([1]);
    toGraveyard(game, "Manalith");
    toGraveyard(game, "Gilded Lotus"); // {5}, more than there is
    expect(offeredX(game, osgir, 1)).toEqual([1, 3]);
    toGraveyard(game, "Ornithopter");
    expect(offeredX(game, osgir, 1)).toEqual([0, 1, 3]);
    activate(game, osgir, 1, { x: 1 });
    expect(zone(game, ring)).toBe("exile");
    expect(tokensNamed(game, "Sol Ring", A)).toBe(2);
  });
});

describe("a cost reduction comes off after X is announced, so it pays for more X than the mana does (rules 601.2b, 601.2f, 602.2b)", () => {
  it("Forensic Gadgeteer: with four mana Steel Hellkite's {X} is offered up to 5, and with none at 0 (it can't take off the last mana)", () => {
    const game = bare();
    const hellkite = spawn(game, "Steel Hellkite");
    spawn(game, "Forensic Gadgeteer");
    expect(offeredX(game, hellkite, 1)).toEqual([0]);
    const four = lands(game, "Wastes", 4);
    expect(offeredX(game, hellkite, 1)).toEqual([0, 1, 2, 3, 4, 5]);
    activate(game, hellkite, 1, { x: 5 });
    expect(tappedOf(game, four)).toBe(4);
  });

  it("Forensic Gadgeteer: with four mana Prototype Portal copies the Gilded Lotus it exiled, mana value 5", () => {
    const { game, a } = table();
    lands(game, "Wastes", 4);
    const lotus = toHand(game, "Gilded Lotus");
    pickModes(a, 0);
    pickFromZone(a, lotus);
    const portal = enter(game, "Prototype Portal");
    expect(zone(game, lotus)).toBe("exile");
    expect(offeredX(game, portal, 0)).toEqual([]);
    spawn(game, "Forensic Gadgeteer");
    expect(offeredX(game, portal, 0)).toEqual([5]);
  });

  it("Training Grounds: Mirror Entity for one land at X = 3, Lazav for three as a creature card of mana value 5 (its ruling on {X})", () => {
    const game = bare();
    spawn(game, "Training Grounds");
    lands(game, "Plains", 1);
    const entity = spawn(game, "Mirror Entity");
    expect(Math.max(...offeredX(game, entity, 0))).toBe(3);
    activate(game, entity, 0, { x: 3 });
    expect(pt(game, entity)).toEqual({ power: 3, toughness: 3 });

    const other = bare();
    spawn(other, "Training Grounds");
    lands(other, "Island", 3);
    toGraveyard(other, "Hill Giant");
    toGraveyard(other, "Serra Angel");
    toGraveyard(other, "Craw Wurm"); // {6} less {2}, one more than there is
    const lazav = spawn(other, "Lazav, the Multifarious");
    expect(offeredX(other, lazav, 0).sort()).toEqual([4, 5]);
  });

  it("Goblin Electromancer: three of them and one Mountain cast Fireball for 3", () => {
    const game = bare();
    for (let i = 0; i < 3; i += 1) spawn(game, "Goblin Electromancer");
    lands(game, "Mountain", 1);
    const fireball = toHand(game, "Fireball");
    expect(castsOf(game, fireball)[0].xCost?.maxX).toBe(3);
    cast(game, fireball, { x: 3, targets: [ref(B)] });
    expect(life(game, B)).toBe(37);
  });

  it("Etherium Sculptor: Everflowing Chalice is kicked twice for three mana, once for one, and once for none beside two of them", () => {
    const kicks = (sculptors: number, mana: number): number[] => {
      const game = bare();
      for (let i = 0; i < sculptors; i += 1) spawn(game, "Etherium Sculptor");
      lands(game, "Wastes", mana);
      return castsOf(game, toHand(game, "Everflowing Chalice")).map((o) => o.kickCount ?? 0);
    };
    expect([0, 1, 2, 3].map((mana) => kicks(0, mana).length - 1)).toEqual([0, 0, 1, 1]);
    expect([0, 1, 2, 3].map((mana) => kicks(1, mana).length - 1)).toEqual([0, 1, 1, 2]);
    expect([0, 1, 2, 3].map((mana) => kicks(2, mana).length - 1)).toEqual([1, 1, 2, 2]);
  });

  describe("Hinata, Dawn-Crowned: spells you cast cost {1} less for each target", () => {
    /** Alice's offers for `card` off so many Mountains and two Islands, beside Hinata and four of Bob's Bears: seven targets. */
    const under = (card: string, mountains: number): { game: Game; id: ObjectId; offers: CastOffer[] } => {
      const game = bare();
      spawn(game, "Hinata, Dawn-Crowned");
      for (let i = 0; i < 4; i += 1) spawn(game, "Grizzly Bears", B);
      lands(game, "Mountain", mountains);
      lands(game, "Island", 2);
      const id = toHand(game, card);
      return { game, id, offers: castsOf(game, id) };
    };

    it("Banefire's X is one more than the mana left for it", () => {
      const { game, id, offers } = under("Banefire", 3);
      expect(offers[0].xCost?.maxX).toBe(5);
      cast(game, id, { x: 5, targets: [ref(B)] });
      expect(life(game, B)).toBe(35);
    });

    it("Crackle with Power: each number of targets has the X it leaves room for", () => {
      const { game, id, offers } = under("Crackle with Power", 5);
      // {X}{X}{X}{R}{R} for seven mana: X is 1 with no target, 2 with one or two.
      expect(offers).toHaveLength(1);
      expect(offers[0]).toMatchObject({ targetCount: { min: 0, max: 2 }, xCost: { minXByTargetCount: [0, 1, 2], maxXByTargetCount: [1, 2, 2] } });
      cast(game, id, { x: 2, targets: [ref(B), ref(A)] });
      expect(life(game, B)).toBe(30);
    });

    it("Curse of the Swine: every creature there is, for {U}{U}", () => {
      const { offers } = under("Curse of the Swine", 0);
      expect(offers[0]).toMatchObject({ targetCount: { min: 0, max: 5 }, xCost: { maxXByTargetCount: [0, 1, 2, 3, 4, 5] } });
    });

    it("Comet Storm is kicked for as many targets as there are, each kick {1} dearer and its target {1} cheaper", () => {
      const { game, id, offers } = under("Comet Storm", 2);
      expect(offers.map((o) => o.kickCount ?? 0)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(offers.map((o) => o.xCost?.maxX)).toEqual([3, 3, 3, 3, 3, 3, 3]);
      const bears = named(game, "Grizzly Bears", B);
      cast(game, id, { kicked: true, kickCount: 4, x: 3, targets: [ref(B), ...bears.map((bear) => ref(bear))] });
      expect(life(game, B)).toBe(37);
      expect(bears.map((bear) => zone(game, bear))).toEqual(["graveyard", "graveyard", "graveyard", "graveyard"]);
    });

    it("and for forty creatures too, no set of them tried", () => {
      const game = bare();
      spawn(game, "Hinata, Dawn-Crowned");
      for (let i = 0; i < 40; i += 1) spawn(game, "Grizzly Bears", B);
      lands(game, "Mountain", 4);
      const offers = castsOf(game, toHand(game, "Comet Storm"));
      expect(Math.max(...offers.map((o) => o.kickCount ?? 0))).toBe(42);
    });
  });

  it("three cost reducers: Pyromatics is replicated twice for three Mountains", () => {
    const game = bare();
    for (let i = 0; i < 3; i += 1) spawn(game, "Goblin Electromancer");
    lands(game, "Mountain", 3);
    const pyromatics = toHand(game, "Pyromatics");
    // {1}{R} three times, less {3}.
    expect(castsOf(game, pyromatics).map((o) => o.keywordCosts?.replicate ?? [])).toEqual([[], [1], [2]]);
  });
});

describe("retrace is an additional cost of casting the card, whichever part of it that is (rules 702.81a, 118.9d)", () => {
  /** Alice's main phase with Six out, a land card in hand to discard, and `card` in her graveyard. */
  const withSix = (card: string, ...ls: readonly (readonly [string, number])[]): { game: Game; inGraveyard: ObjectId } => {
    const game = bare();
    spawn(game, "Six");
    for (const [land, n] of ls) lands(game, land, n);
    toHand(game, "Forest");
    return { game, inGraveyard: toGraveyard(game, card) };
  };

  it("Six: a card cast prototyped costs its prototype cost (rule 718.3a)", () => {
    const { game, inGraveyard } = withSix("Combat Thresher", ["Plains", 3]); // {7}, prototype {2}{W}
    expect(castsOf(game, inGraveyard)).toMatchObject([{ via: "retrace", prototype: true, manaCost: "{2}{W}" }]);
    cast(game, inGraveyard, { via: "retrace", prototype: true });
    expect(graveyard(game)).toHaveLength(1); // the land discarded
    expect(pt(game, inGraveyard)).toEqual({ power: 1, toughness: 1 });
  });

  it("Six: either half of a Room, and the back of a modal double-faced card (rules 709.3a, 712.11b)", () => {
    const room = withSix("Unholy Annex // Ritual Chamber", ["Swamp", 5]);
    expect(costsOf(room.game, room.inGraveyard)).toEqual(["{2}{B}", "{3}{B}{B}"]);
    cast(room.game, room.inGraveyard, { via: "retrace", face: 2 });
    expect(zone(room.game, room.inGraveyard)).toBe("battlefield");
    expect(tokensNamed(room.game, "Demon Token", A)).toBe(1); // Ritual Chamber, unlocked

    const jorn = withSix("Jorn, God of Winter", ["Island", 2], ["Swamp", 1]);
    expect(costsOf(jorn.game, jorn.inGraveyard)).toEqual(["{1}{U}{B}"]);
    cast(jorn.game, jorn.inGraveyard, { via: "retrace", face: 1 });
    expect(named(jorn.game, "Kaldring, the Rimestaff", A)).toEqual([jorn.inGraveyard]);
    // A land isn't cast, its back or not (305.9).
    const florahedron = withSix("Tangled Florahedron", ["Forest", 4]);
    expect(castsOf(florahedron.game, florahedron.inGraveyard).map((o) => o.cardName)).toEqual(["Tangled Florahedron"]);
  });

  it("Wrenn and Six's emblem: each half of a split card, and an Adventure as the instant it is (rule 601.3e)", () => {
    const game = bare();
    const wrenn = spawn(game, "Wrenn and Six");
    game.state.objects[wrenn].counters.loyalty = 7;
    loyalty(game, wrenn, -7);
    lands(game, "Mountain", 2);
    lands(game, "Island", 2);
    toHand(game, "Forest");
    const fire = toGraveyard(game, "Fire // Ice");
    expect(castsOf(game, fire).map((o) => [o.cardName, o.manaCost])).toEqual([["Fire", "{1}{R}"], ["Ice", "{1}{U}"]]);
    cast(game, fire, { via: "retrace", face: 1, targets: [ref(B)], division: [2] });
    expect(life(game, B)).toBe(38);
    expect(zone(game, fire)).toBe("graveyard");
    toHand(game, "Forest");
    lands(game, "Mountain", 3);
    // Stomp, never the Giant.
    expect(castsOf(game, toGraveyard(game, "Bonecrusher Giant")).map((o) => o.cardName)).toEqual(["Stomp"]);
  });
});

describe("the other keywords a card in a graveyard is given are for any part of it too (rules 601.3e, 709.3a, 712.11c)", () => {
  it('Lier, Disciple of the Drowned: "you can cast Stomp with flashback, but not Bonecrusher Giant" (its ruling)', () => {
    const game = bare();
    spawn(game, "Lier, Disciple of the Drowned");
    const mountains = lands(game, "Mountain", 3);
    const giant = toGraveyard(game, "Bonecrusher Giant");
    expect(castsOf(game, giant)).toMatchObject([{ via: "flashback", face: 1, cardName: "Stomp", manaCost: "{1}{R}" }]);
    cast(game, giant, { via: "flashback", face: 1, targets: [ref(B)] });
    expect(life(game, B)).toBe(38);
    expect(tappedOf(game, mountains)).toBe(2);
    expect(zone(game, giant)).toBe("exile");
  });

  it("Songcrafter Mage: a split card is cast with harmonize as either half, each for its own mana cost", () => {
    const { game, a } = table({ life: 40 });
    const fire = toGraveyard(game, "Fire // Ice");
    pickTargets(a, fire);
    enter(game, "Songcrafter Mage", A);
    lands(game, "Mountain", 2);
    lands(game, "Island", 1);
    const ways = castsOf(game, fire).filter((o) => o.harmonizeTap === undefined);
    expect(ways.map((o) => [o.cardName, o.manaCost])).toEqual([["Fire", "{1}{R}"], ["Ice", "{1}{U}"]]);
    cast(game, fire, { via: "harmonize", face: 1, targets: [ref(B)], division: [2] });
    expect(life(game, B)).toBe(38);
    expect(zone(game, fire)).toBe("exile");
  });

  it("Green Goblin: each half or face of a card discarded this turn has mayhem for its own mana cost, prototyped too", () => {
    const costs = (card: string): (readonly [string, string])[] => {
      const game = bare();
      spawn(game, "Green Goblin");
      for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) lands(game, land, 2);
      const discarded = toHand(game, card);
      game.debugApplyEffect(A, { kind: "discard-hand", who: "you" });
      settle(game);
      expect(zone(game, discarded)).toBe("graveyard");
      return castsOf(game, discarded).map((o) => [o.cardName, o.manaCost ?? ""] as const);
    };
    expect(costs("Fire // Ice")).toEqual([["Fire", "{1}{R}"], ["Ice", "{1}{U}"]]);
    expect(costs("Jorn, God of Winter")).toEqual([["Jorn, God of Winter", "{2}{G}"], ["Kaldring, the Rimestaff", "{1}{U}{B}"]]);
    expect(costs("Combat Thresher")).toEqual([["Combat Thresher", "{7}"], ["Combat Thresher", "{2}{W}"]]);
    expect(costs("Bonecrusher Giant")).toEqual([["Bonecrusher Giant", "{2}{R}"], ["Stomp", "{1}{R}"]]);
  });

  it("a cost equal to a card's mana cost is its prototype's for a prototyped spell: escape, foretell (The Master of Keys's ruling)", () => {
    const escaping = bare();
    spawn(escaping, "Underworld Breach");
    lands(escaping, "Plains", 3);
    const others = ["Wastes", "Wastes", "Wastes"].map((name) => toGraveyard(escaping, name));
    const thresher = toGraveyard(escaping, "Combat Thresher");
    expect(castsOf(escaping, thresher)).toMatchObject([{ via: "escape", prototype: true, manaCost: "{2}{W}" }]);
    cast(escaping, thresher, { via: "escape", prototype: true, escapeExile: others });
    expect(pt(escaping, thresher)).toEqual({ power: 1, toughness: 1 });

    const { game } = table({ life: 40 });
    spawn(game, "Dream Devourer");
    lands(game, "Plains", 2);
    const foretold = toHand(game, "Combat Thresher");
    game.dispatch({ type: "foretell", player: A, card: foretold });
    nextTurn(game);
    nextTurn(game);
    // {2}{W} less {2}.
    expect(castsOf(game, foretold)).toMatchObject([{ prototype: true, manaCost: "{W}" }]);
    cast(game, foretold, { via: "foretell", prototype: true });
    expect(pt(game, foretold)).toEqual({ power: 1, toughness: 1 });
  });
});

describe("a triggered mana ability's extra is free of what the mana it's added to may be spent on (rule 605.1b; Kinnan's and Mirari's Wake's rulings)", () => {
  it("Herd Heirloom: with Kinnan its extra mana casts a noncreature spell, its own floating, and the window isn't passed", () => {
    const game = bare();
    spawn(game, "Kinnan, Bonder Prodigy");
    const herd = spawn(game, "Herd Heirloom");
    const opt = toHand(game, "Opt");
    expect(game.isDeadForMana(A)).toBe(false);
    expect(castsOf(game, opt)).toHaveLength(1);
    cast(game, opt, { settle: false });
    expect(isTapped(game, herd)).toBe(true);
    // The Heirloom's own {U}, still for creature spells alone.
    expect(pool(game)).toBe("U");
    expect(castsOf(game, toHand(game, "Shock"))).toEqual([]);
    expect(game.state.players[A].manaPool[0].restriction).toBeDefined();
  });

  it("Herd Heirloom: both its mana and Kinnan's cast a creature spell, and neither two mana of a noncreature one", () => {
    const game = bare();
    spawn(game, "Kinnan, Bonder Prodigy");
    spawn(game, "Herd Heirloom");
    expect(castsOf(game, toHand(game, "Divination"))).toEqual([]);
    expect(castsOf(game, toHand(game, "Counterspell"))).toEqual([]);
    const looter = toHand(game, "Merfolk Looter");
    cast(game, looter);
    expect(zone(game, looter)).toBe("battlefield");
    expect(pool(game)).toBe("");
  });

  it("Caged Sun: its additional {G} off a Cavern of Souls pays for Giant Growth", () => {
    const game = bare();
    const sun = spawn(game, "Caged Sun");
    game.state.objects[sun].chosenOnEnter = "G";
    const cavern = spawn(game, "Cavern of Souls");
    game.state.objects[cavern].chosenCreatureType = "Bear";
    const bears = spawn(game, "Grizzly Bears");
    const size = pt(game, bears).power;
    cast(game, toHand(game, "Giant Growth"), { targets: [ref(bears)] });
    expect(pt(game, bears).power).toBe(size + 3);
    expect(isTapped(game, cavern)).toBe(true);
    expect(pool(game)).toBe("G");
  });
});

describe("untapping a permanent as a cost (rules 118.11, 122.1d)", () => {
  const refused = (game: Game, source: ObjectId, index = 0): string | null =>
    game.canDispatch({ type: "activate-ability", player: A, source, abilityIndex: index, targets: [] });

  it("Halo Fountain: a tapped creature with a stun counter pays, the counter coming off", () => {
    const game = bare();
    const fountain = spawn(game, "Halo Fountain");
    const bear = spawn(game, "Grizzly Bears", A, { tapped: true });
    game.state.objects[bear].counters.stun = 2;
    lands(game, "Plains", 1);
    expect(activationsOf(game, fountain, 0)).toHaveLength(1);
    activate(game, fountain, 0);
    expect(counters(game, bear, "stun")).toBe(1);
    expect(isTapped(game, bear)).toBe(true);
    expect(tokensNamed(game, "Citizen Token", A)).toBe(1);
  });

  it("Halo Fountain: one is chosen among the stunned and the others", () => {
    const { game, a } = table();
    const fountain = spawn(game, "Halo Fountain");
    const [stunned, free] = [1, 2].map(() => spawn(game, "Grizzly Bears", A, { tapped: true }));
    game.state.objects[stunned].counters.stun = 1;
    lands(game, "Plains", 1);
    const seen = pickPermanents(a, stunned);
    activate(game, fountain, 0);
    expect([...seen.offered].sort()).toEqual([stunned, free].sort());
    expect([counters(game, stunned, "stun"), isTapped(game, stunned), isTapped(game, free)]).toEqual([0, true, true]);
  });

  it("Halo Fountain: a creature that can't become untapped doesn't pay (Blossombind's ruling)", () => {
    const { game, a } = table();
    const fountain = spawn(game, "Halo Fountain");
    const bear = spawn(game, "Grizzly Bears", A, { tapped: true });
    auraOn(game, "Blossombind", bear, B);
    lands(game, "Plains", 1);
    expect(refused(game, fountain)).not.toBeNull();
    const free = spawn(game, "Grizzly Bears", A, { tapped: true });
    const other = spawn(game, "Grizzly Bears", A, { tapped: true });
    const seen = pickPermanents(a, free);
    activate(game, fountain, 0);
    expect([...seen.offered].sort()).toEqual([free, other].sort());
  });

  it("{Q}: a stunned creature pays with the counter and stays tapped; one that can't become untapped doesn't pay", () => {
    const game = bare();
    const merrow = spawn(game, "Merrow Wavebreakers", A, { tapped: true });
    game.state.objects[merrow].counters.stun = 1;
    lands(game, "Island", 4);
    activate(game, merrow, 0);
    expect([counters(game, merrow, "stun"), isTapped(game, merrow)]).toEqual([0, true]);
    expect(keywords(game, merrow).has("flying")).toBe(true);
    auraOn(game, "Blossombind", merrow, B);
    expect(refused(game, merrow)).not.toBeNull();
  });

  it('Fear of Sleep Paralysis: "opponents can\'t use tapped permanents with stun counters on them to pay" (its ruling)', () => {
    const game = bare();
    spawn(game, "Fear of Sleep Paralysis", B);
    const fountain = spawn(game, "Halo Fountain");
    const merrow = spawn(game, "Merrow Wavebreakers", A, { tapped: true });
    game.state.objects[merrow].counters.stun = 1;
    lands(game, "Plains", 1);
    lands(game, "Island", 2);
    expect(refused(game, fountain)).not.toBeNull();
    expect(refused(game, merrow)).not.toBeNull();
  });
});

describe("a cost another permanent gives, for the spell being cast and by the one of several that's named (rules 718.3a, 118.9)", () => {
  const withCounters = (...times: number[]): Game => {
    const game = bare();
    for (const n of times) game.state.objects[spawn(game, "As Foretold")].counters.time = n;
    return game;
  };
  /** The ways Alice is offered to cast `card` rather than for its mana cost. */
  const forNothing = (game: Game, card: ObjectId): CastOffer[] => castsOf(game, card).filter((o) => o.altCost === true);

  it("As Foretold: a prototyped spell has its prototype's mana value", () => {
    const seven = withCounters(7);
    expect(forNothing(seven, toHand(seven, "Combat Thresher")).map((o) => o.prototype === true)).toEqual([false, true]);
    const game = withCounters(3);
    const thresher = toHand(game, "Combat Thresher");
    expect(forNothing(game, thresher).map((o) => o.prototype)).toEqual([true]);
    cast(game, thresher, { altCost: true, prototype: true });
    expect(pt(game, thresher)).toEqual({ power: 1, toughness: 1 });
    expect(castsOf(withCounters(2), toHand(withCounters(2), "Combat Thresher"))).toEqual([]);
  });

  it("Aluren and Dream Halls: so has it that mana value and that color", () => {
    const aluren = bare();
    spawn(aluren, "Aluren", B);
    expect(forNothing(aluren, toHand(aluren, "Combat Thresher")).map((o) => o.prototype)).toEqual([true]);
    const halls = bare();
    spawn(halls, "Dream Halls");
    const thresher = toHand(halls, "Combat Thresher");
    expect(forNothing(halls, thresher)).toEqual([]);
    toHand(halls, "Swords to Plowshares");
    expect(forNothing(halls, thresher).map((o) => o.prototype)).toEqual([true]);
  });

  it('two As Foretolds: "you may cast one spell for each of them" (ruling), the one that reaches less unless the other is named', () => {
    for (const times of [[1, 3], [3, 1]]) {
      const game = withCounters(...times);
      const courser = toHand(game, "Centaur Courser");
      const shock = toHand(game, "Shock");
      expect(forNothing(game, shock).map((o) => o.altCostText)).toEqual([
        "without paying its mana cost, by the As Foretold for mana value 1 or less",
        "without paying its mana cost, by the As Foretold for mana value 3 or less",
      ]);
      cast(game, shock, { targets: [ref(B)], altCost: true });
      expect(life(game, B)).toBe(38);
      expect(forNothing(game, courser), `time counters ${times.join(" and ")}`).toHaveLength(1);
      cast(game, courser, { altCost: true });
      expect(forNothing(game, toHand(game, "Shock"))).toEqual([]);
    }
    const game = withCounters(1, 3);
    cast(game, toHand(game, "Shock"), { targets: [ref(B)], altCost: true, altCostIndex: 1 });
    expect(forNothing(game, toHand(game, "Centaur Courser"))).toEqual([]);
    expect(forNothing(game, toHand(game, "Shock"))).toHaveLength(1);
    // Two alike are one way to pay, twice a turn.
    const alike = withCounters(1, 1);
    expect(forNothing(alike, toHand(alike, "Shock")).map((o) => o.altCostText)).toEqual(["without paying its mana cost"]);
  });
});

describe('who adds a triggered mana ability\'s mana: "its controller adds" (Wild Growth), "that player adds" (Mana Flare)', () => {
  /** Alice, with Piracy resolved, and Bob's `land`. */
  const pirating = (land: string): { game: Game; land: ObjectId } => {
    const game = bare();
    lands(game, "Island", 2);
    const theirs = spawn(game, land, B);
    cast(game, toHand(game, "Piracy"));
    return { game, land: theirs };
  };
  const tap = (game: Game, land: ObjectId): void => activate(game, land, 0);

  it("Wild Growth: the {G} is the land's controller's, whoever taps it (Piracy)", () => {
    const { game, land } = pirating("Swamp");
    auraOn(game, "Wild Growth", land, B);
    tap(game, land);
    expect({ alice: pool(game, A), bob: pool(game, B) }).toEqual({ alice: "B", bob: "G" });
  });

  it("Fertile Ground: nor is its color a pick of whoever taps", () => {
    const { game, land } = pirating("Swamp");
    auraOn(game, "Fertile Ground", land, B);
    expect(activationsOf(game, land, 0)).toHaveLength(1);
    tap(game, land);
    expect([pool(game, A), pool(game, B).length]).toEqual(["B", 1]);
  });

  it("Mana Flare: that player is whoever tapped it", () => {
    const { game, land } = pirating("Swamp");
    spawn(game, "Mana Flare", B);
    tap(game, land);
    expect({ alice: pool(game, A), bob: pool(game, B) }).toEqual({ alice: "BB", bob: "" });
  });

  it("Wild Growth on a land its controller doesn't own, sacrificed for its mana: still that controller's", () => {
    const game = bare();
    const vein = spawn(game, "Crystal Vein", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, duration: "permanent" } as never, [ref(vein)]);
    expect(game.state.objects[vein].controller).toBe(A);
    auraOn(game, "Wild Growth", vein, A);
    activate(game, vein, 1);
    expect(graveyard(game, B)).toContain(vein);
    expect({ alice: pool(game, A), bob: pool(game, B) }).toEqual({ alice: "CCG", bob: "" });
  });
});

describe("mana that costs its permanent counters is the player's to make, and a window it would do something in isn't passed", () => {
  /** Whether Alice's main phase, `name` her only source with `counters` of `kind` on it and `spell` in her hand, is passed for her. */
  const passed = (name: string, kind: string, n: number, spell: string): boolean => {
    const game = bare();
    const source = spawn(game, name);
    game.state.objects[source].counters[kind] = n;
    for (const id of [...hand(game)]) game.debugMove(id, "library");
    toHand(game, spell);
    return game.isDeadForMana(A);
  };

  it('Runaway Steam-Kin: "Remove three +1/+1 counters from this creature: Add {R}{R}{R}"', () => {
    expect(passed("Runaway Steam-Kin", "+1/+1", 3, "Lightning Strike")).toBe(false);
    expect(passed("Runaway Steam-Kin", "+1/+1", 2, "Lightning Strike")).toBe(true);
    expect(passed("Runaway Steam-Kin", "+1/+1", 3, "Counterspell")).toBe(true);
  });

  it("Gemstone Mine, and Mage-Ring Network's storage counters", () => {
    expect(passed("Gemstone Mine", "mining", 1, "Lightning Bolt")).toBe(false);
    expect(passed("Gemstone Mine", "mining", 1, "Lightning Strike")).toBe(true);
    expect(passed("Mage-Ring Network", "storage", 2, "Mind Stone")).toBe(false);
  });
});
