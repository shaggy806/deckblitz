import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A, B, activate, cast, checkStateBased, counters, enter, hand, lands, life, loyalty, named, pickTargets, ref, registryOf, settle, spawn, table, toExile, toGraveyard,
  toHand, toStep, tokensNamed, zone,
} from "./harness.js";

/**
 * What a cost comes to, what may pay it and whether it can be paid: faults found when the most
 * played cards were read against their official text and rulings (2026-12-23 and 24).
 */
const bare = (): Game => table({ openingHandSize: 0 }).game;
const make = (game: Game, token: string, count: number): void => {
  game.debugApplyEffect(A, { kind: "create-token", token, count });
  checkStateBased(game);
  settle(game);
};
const refusal = (game: Game, card: ObjectId): string | null => game.canDispatch({ type: "cast-spell", player: A, card, targets: [] });
const offered = (game: Game, card: ObjectId): boolean => game.legalActions(A).some((o) => o.kind === "cast-spell" && o.card === card);
const tapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped;
const tappedTokens = (game: Game): number =>
  game.battlefield
    .map((id) => game.state.objects[id])
    .filter((o) => o.isToken && o.tapped)
    .reduce((n, o) => n + (o.stackCount ?? 1), 0);
/** Everything of `names` alice controls, and whether she can cast `spell` off it. */
const castsOff = (spell: string, ...names: string[]): boolean => {
  const game = bare();
  for (const name of names) spawn(game, name, A);
  return offered(game, toHand(game, spell, A));
};

describe("a permanent that makes mana is one to tap for another's mana ability as well (rules 601.2g, 605.3a)", () => {
  it('Urza, Lord High Artificer: "You can tap any untapped artifact you control": two mana rocks cast Counterspell', () => {
    const held = (artifacts: readonly string[]): { counterspell: boolean; passedForThem: boolean } => {
      const game = bare();
      spawn(game, "Urza, Lord High Artificer", A);
      for (const name of artifacts) spawn(game, name, A);
      lands(game, "Forest", 2, B);
      const counterspell = toHand(game, "Counterspell", A);
      const bears = toHand(game, "Grizzly Bears", B);
      game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "precombat-main" && s.priority.holder === B);
      cast(game, bears, { player: B, settle: false });
      game.advanceUntil((s) => s.priority.holder === A);
      return { counterspell: offered(game, counterspell), passedForThem: game.isDeadForMana(A) };
    };
    // Artifacts that make no mana of their own.
    expect(held(["Darksteel Relic", "Darksteel Relic"])).toEqual({ counterspell: true, passedForThem: false });
    expect(held(["Sol Ring", "Thought Vessel"])).toEqual({ counterspell: true, passedForThem: false });
    expect(held(["Sol Ring"]).counterspell).toBe(false);
  });

  it("Urza: each rock is tapped once, for its own mana or for his", () => {
    // {2}{U}{U}: an Island's {U}, Mind Stone's for Urza, and Sol Ring's own {C}{C}.
    expect(castsOff("Glorious Anthem", "Urza, Lord High Artificer", "Plains", "Plains", "Mind Stone")).toBe(true);
    const game = bare();
    spawn(game, "Urza, Lord High Artificer", A);
    const rocks = ["Island", "Sol Ring", "Mind Stone"].map((name) => spawn(game, name, A));
    const spell = toHand(game, "Sower of Temptation", A); // {2}{U}{U}
    cast(game, spell);
    expect(zone(game, spell)).toBe("battlefield");
    expect(rocks.map((id) => tapped(game, id))).toEqual([true, true, true]);
    expect(game.state.players[A].manaPool).toEqual([]);
    // {3}{U}{U} is one more than there is, whichever way each is tapped.
    expect(castsOff("Air Elemental", "Urza, Lord High Artificer", "Island", "Sol Ring", "Mind Stone")).toBe(false);
  });

  it("Urza: Treasures are tapped for him, not sacrificed", () => {
    const game = bare();
    spawn(game, "Urza, Lord High Artificer", A);
    make(game, "Treasure Token", 5);
    const elemental = toHand(game, "Air Elemental", A); // {3}{U}{U}
    cast(game, elemental);
    expect(zone(game, elemental)).toBe("battlefield");
    expect([tokensNamed(game, "Treasure Token", A), tappedTokens(game)]).toEqual([5, 5]);
    // One of them still pays the {R} he can't: {U}{R} off a Treasure and a rock, the rock tapped for him.
    expect(castsOff("Izzet Charm", "Urza, Lord High Artificer", "Treasure Token", "Mind Stone")).toBe(true);
    expect(castsOff("Izzet Charm", "Urza, Lord High Artificer", "Treasure Token", "Island")).toBe(true);
    expect(castsOff("Izzet Charm", "Urza, Lord High Artificer", "Sol Ring", "Mind Stone")).toBe(false);
  });

  it("Springleaf Drum, Birchlore Rangers, Heritage Druid: a creature that makes mana pays their cost", () => {
    // "{T}, Tap an untapped creature you control": Llanowar Elves, the only one.
    expect(castsOff("Lightning Bolt", "Springleaf Drum", "Llanowar Elves")).toBe(true);
    expect(castsOff("Grizzly Bears", "Springleaf Drum", "Llanowar Elves")).toBe(false);
    expect(castsOff("Grizzly Bears", "Springleaf Drum", "Llanowar Elves", "Llanowar Elves")).toBe(true);
    // Two Drums with two of them: {U}{R}.
    expect(castsOff("Izzet Charm", "Springleaf Drum", "Springleaf Drum", "Llanowar Elves", "Llanowar Elves")).toBe(true);
    expect(castsOff("Izzet Charm", "Springleaf Drum", "Springleaf Drum", "Llanowar Elves")).toBe(false);
    // "Tap two untapped Elves you control": the Rangers and one, or two.
    expect(castsOff("Lightning Bolt", "Birchlore Rangers", "Llanowar Elves")).toBe(true);
    const game = bare();
    spawn(game, "Birchlore Rangers", A, { tapped: true });
    const elves = [spawn(game, "Llanowar Elves", A), spawn(game, "Llanowar Elves", A)];
    const bolt = toHand(game, "Lightning Bolt", A);
    expect(offered(game, bolt)).toBe(true);
    cast(game, bolt, { targets: [{ kind: "player", player: B }] });
    expect(elves.map((id) => tapped(game, id))).toEqual([true, true]);
    // "Tap three untapped Elves": two that have just come under your control and one that taps for {G} itself.
    const druid = bare();
    spawn(druid, "Heritage Druid", A, { tapped: true });
    spawn(druid, "Llanowar Elves", A, { sick: true });
    spawn(druid, "Llanowar Elves", A, { sick: true });
    spawn(druid, "Llanowar Elves", A);
    expect(refusal(druid, toHand(druid, "Centaur Courser", A))).toBeNull(); // {2}{G}
  });
});

describe("a permanent with a mana ability that sacrifices it and one that doesn't", () => {
  it('Jaheira, Friend of the Forest: a Treasure token taps for {G} and stays', () => {
    const { game } = table();
    spawn(game, "Jaheira, Friend of the Forest");
    make(game, "Treasure Token", 2);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect([tokensNamed(game, "Treasure Token", A), tappedTokens(game)]).toEqual([2, 2]);
    // {R} it makes only by being sacrificed, and the other one taps for the {G}.
    const other = bare();
    spawn(other, "Jaheira, Friend of the Forest");
    make(other, "Treasure Token", 2);
    cast(other, toHand(other, "Kird Ape", A)); // {R}
    expect(tokensNamed(other, "Treasure Token", A)).toBe(1);
    cast(other, toHand(other, "Llanowar Elves", A)); // {G}
    expect([tokensNamed(other, "Treasure Token", A), tappedTokens(other)]).toEqual([1, 1]);
  });

  it("Galazeth Prismari: Treasures cast an instant or sorcery by tapping, and anything else by being sacrificed", () => {
    const left = (spell: string): number => {
      const game = bare();
      spawn(game, "Galazeth Prismari", A);
      make(game, "Treasure Token", 2);
      const card = toHand(game, spell, A);
      cast(game, card);
      return tokensNamed(game, "Treasure Token", A);
    };
    expect(left("Think Twice")).toBe(2); // {1}{U}, an instant
    expect(left("Grizzly Bears")).toBe(0);
  });

  it("Crystal Vein, Dwarven Ruins, Ancient Spring, Tinder Farm: tapped for one mana, and sacrificed only for two", () => {
    const after = (land: string, spell: string, ...with_: string[]): string[] => {
      const game = bare();
      const id = spawn(game, land, A);
      game.state.objects[id].tapped = false; // some of them enter tapped
      for (const name of with_) spawn(game, name, A);
      const card = toHand(game, spell, A);
      cast(game, card);
      expect(zone(game, card)).toBe("battlefield");
      return [zone(game, id)];
    };
    expect(after("Crystal Vein", "Ornithopter of Paradise", "Forest")).toEqual(["battlefield"]); // {2}
    expect(after("Crystal Vein", "Ornithopter of Paradise")).toEqual(["graveyard"]);
    expect(after("Dwarven Ruins", "Kird Ape")).toEqual(["battlefield"]); // {R}
    expect(after("Tinder Farm", "Llanowar Elves")).toEqual(["battlefield"]); // {G}
    expect(after("Ancient Spring", "Ornithopter of Paradise", "Forest")).toEqual(["battlefield"]);
    // Two of them and a Forest for {4}: one goes.
    const game = bare();
    const veins = [spawn(game, "Crystal Vein", A), spawn(game, "Crystal Vein", A)];
    spawn(game, "Forest", A);
    cast(game, toHand(game, "Thran Dynamo", A)); // {4}
    expect(veins.map((id) => zone(game, id)).sort()).toEqual(["battlefield", "graveyard"]);
  });

  it("Cryptolith Rite with Basal Thrull and Wall of Roots: tapped for the Rite, nothing used up", () => {
    const game = bare();
    spawn(game, "Cryptolith Rite", A);
    const thrull = spawn(game, "Basal Thrull", A);
    const wall = spawn(game, "Wall of Roots", A);
    cast(game, toHand(game, "Grizzly Bears", A));
    expect([zone(game, thrull), tapped(game, thrull), tapped(game, wall), game.state.objects[wall].counters["-0/-1"] ?? 0]).toEqual(["battlefield", true, true, 0]);
  });
});

describe("a stack of tokens that each have a mana ability", () => {
  it("Jaheira: paying one {G} taps one of seventeen Soldiers", () => {
    for (const soldiers of [16, 17, 40]) {
      const { game } = table();
      spawn(game, "Jaheira, Friend of the Forest");
      make(game, "Soldier Token", soldiers);
      toStep(game, "precombat-main", A);
      lands(game, "Forest", 5);
      const wurm = toHand(game, "Craw Wurm"); // {4}{G}{G}
      cast(game, wurm);
      expect(zone(game, wurm)).toBe("battlefield");
      expect([tappedTokens(game), tokensNamed(game, "Soldier Token", A)], `${soldiers} Soldiers`).toEqual([1, soldiers]);
    }
  });

  it("Jaheira, Cryptolith Rite: six of seventeen pay {4}{G}{G}, and forty pay an {X} of 39", () => {
    for (const source of ["Jaheira, Friend of the Forest", "Cryptolith Rite"]) {
      for (const soldiers of [16, 17]) {
        const { game } = table();
        spawn(game, source);
        make(game, "Soldier Token", soldiers);
        toStep(game, "precombat-main", A);
        const wurm = toHand(game, "Craw Wurm");
        cast(game, wurm);
        expect([zone(game, wurm), tappedTokens(game)], `${source}, ${soldiers} Soldiers`).toEqual(["battlefield", 6]);
      }
    }
    const { game } = table();
    spawn(game, "Jaheira, Friend of the Forest");
    make(game, "Soldier Token", 40);
    toStep(game, "precombat-main", A);
    const hydra = toHand(game, "Mistcutter Hydra", A); // {X}{G}
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === hydra);
    expect(offer?.kind === "cast-spell" ? offer.xCost?.maxX : undefined).toBe(39);
    // By hand each taps alone, as it always has.
    activate(game, named(game, "Soldier Token", A)[0], 0);
    expect(tappedTokens(game)).toBe(1);
  });
});

describe("what a cost sacrifices isn't sacrificed for its mana as well (rules 601.2g-h, 602.2b)", () => {
  /** What alice is offered to sacrifice for `source`'s ability `index`; null where the ability isn't offered. */
  const choices = (game: Game, source: ObjectId, index: number): readonly ObjectId[] | null => {
    const offer = game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === source && o.abilityIndex === index);
    return offer?.kind === "activate-ability" ? (offer.sacrifice?.choices ?? []) : null;
  };
  const onBattlefield = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => game.state.objects[id]?.zone === "battlefield").length;

  it("Goblin Engineer: one Treasure can't be sacrificed for the {R} and for the cost", () => {
    const board = (...artifacts: string[]) => {
      const { game, a } = table({ openingHandSize: 0 });
      const engineer = spawn(game, "Goblin Engineer", A);
      const ids = artifacts.map((name) => spawn(game, name, A));
      const ring = toGraveyard(game, "Sol Ring", A);
      return { game, a, engineer, ids, ring, offered: choices(game, engineer, 0) };
    };
    // An artifact land taps for the {R} and is then sacrificed.
    const furnace = board("Great Furnace");
    expect(furnace.offered).toEqual(furnace.ids);
    activate(furnace.game, furnace.engineer, 0, { targets: [ref(furnace.ring)], sacrifice: furnace.ids[0] });
    expect([zone(furnace.game, furnace.ids[0]), zone(furnace.game, furnace.ring)]).toEqual(["graveyard", "battlefield"]);
    // Two Treasures: one for the {R}, the other for the cost, and Mayhem Devil sees two.
    const two = board("Treasure Token", "Treasure Token");
    spawn(two.game, "Mayhem Devil", A);
    pickTargets(two.a, B);
    activate(two.game, two.engineer, 0, { targets: [ref(two.ring)], sacrifice: two.ids[0] });
    expect([onBattlefield(two.game, two.ids), life(two.game, B)]).toEqual([0, 18]);
    // One alone isn't there to sacrifice once it has made the {R}, a Lotus Petal no more.
    expect(board("Treasure Token").offered).toBeNull();
    expect(board("Lotus Petal").offered).toBeNull();
    // Beside a Mountain either may go; beside a Mind Stone, whose {C} pays no {R}, the Stone alone.
    const mountain = board("Treasure Token", "Mountain");
    expect(mountain.offered).toEqual([mountain.ids[0]]);
    const stone = board("Treasure Token", "Mind Stone");
    expect(stone.offered).toEqual([stone.ids[1]]);
    expect(stone.game.canDispatch({ type: "activate-ability", player: A, source: stone.engineer, abilityIndex: 0, targets: [ref(stone.ring)], sacrifice: stone.ids[0] })).not.toBeNull();
  });

  it('Fountainport: "{2}, {T}, Sacrifice a token: Draw a card" with a land and one Treasure', () => {
    const board = (treasures: number) => {
      const game = bare();
      const port = spawn(game, "Fountainport", A);
      spawn(game, "Forest", A);
      make(game, "Treasure Token", treasures);
      return { game, port, tokens: named(game, "Treasure Token", A) };
    };
    const one = board(1);
    expect(choices(one.game, one.port, 1)).toBeNull();
    const two = board(2);
    expect(choices(two.game, two.port, 1)).toEqual(two.tokens);
    activate(two.game, two.port, 1, { sacrifice: two.tokens[0] });
    expect(onBattlefield(two.game, two.tokens)).toBe(0);
  });

  it("Deadly Dispute: off a Swamp and one Treasure it can't be cast, off two Swamps it can", () => {
    const board = (...names: string[]) => {
      const game = bare();
      const ids = names.map((name) => spawn(game, name, A));
      const dispute = toHand(game, "Deadly Dispute", A); // {1}{B}, sacrifice an artifact or creature
      const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === dispute);
      return { game, ids, dispute, offered: offer?.kind === "cast-spell" ? offer.sacrifice?.choices : undefined };
    };
    expect(board("Swamp", "Treasure Token").offered).toBeUndefined();
    expect(board("Swamp", "Lotus Petal").offered).toBeUndefined();
    expect(board("Swamp", "Swamp", "Treasure Token").offered).toHaveLength(1);
    // A Treasure and Grizzly Bears: the Bears go, and the Treasure's mana pays.
    const bears = board("Swamp", "Treasure Token", "Grizzly Bears");
    expect(bears.offered).toEqual([bears.ids[2]]);
    // With none named the engine finds the one that can.
    cast(bears.game, bears.dispute);
    expect(onBattlefield(bears.game, bears.ids)).toBe(1);
    // Two Treasures: both go.
    const two = board("Swamp", "Treasure Token", "Treasure Token");
    expect(two.offered).toHaveLength(2);
    cast(two.game, two.dispute, { sacrifice: two.ids[1] });
    expect(onBattlefield(two.game, two.ids)).toBe(1);
  });
});

describe("a spell's cost is worked out for the spell it is, already on the stack (rules 601.2a, 601.2f)", () => {
  /** How many of `land` alice needs for bob's `name`, exiled by her Hostage Taker ("you may cast that card"), with `reducer`
   * under `whose` control. */
  const landsForBobs = (name: string, land: string, reducer: string, whose: typeof A): number => {
    for (let n = 0; n < 9; n += 1) {
      const { game, a } = table({ openingHandSize: 0 });
      lands(game, land, n);
      spawn(game, reducer, whose);
      const card = spawn(game, name, B);
      pickTargets(a, card);
      enter(game, "Hostage Taker");
      expect(zone(game, card)).toBe("exile");
      if (offered(game, card)) return n;
    }
    return -1;
  };

  it('"spells you cast cost {1} less" is whoever casts the spell, not whose card it is', () => {
    for (const reducer of ["Jhoira's Familiar", "Foundry Inspector", "Etherium Sculptor", "Enthusiastic Mechanaut"]) {
      expect([landsForBobs("Darksteel Myr", "Wastes", reducer, A), landsForBobs("Darksteel Myr", "Wastes", reducer, B)], reducer).toEqual([2, 3]);
    }
    expect([landsForBobs("Shivan Dragon", "Mountain", "Dragonlord's Servant", A), landsForBobs("Shivan Dragon", "Mountain", "Dragonlord's Servant", B)]).toEqual([5, 6]);
  });

  it("The Great Henge, The Skullspore Nexus: the greatest power is Maro's once the spell has left the hand (their rulings)", () => {
    for (const [name, held] of [["The Great Henge", 7], ["The Skullspore Nexus", 6]] as const) {
      const cost = (forests: number): boolean => {
        const game = bare();
        spawn(game, "Maro", A);
        lands(game, "Forest", forests);
        const spell = toHand(game, name, A);
        while (hand(game, A).length < held) toHand(game, "Wastes", A);
        return offered(game, spell);
      };
      // {9}{G}{G} less 6, {8}{G}{G} less 5... each one more than with the spell itself counted: {1}{G}{G}.
      expect([cost(2), cost(name === "The Great Henge" ? 3 : 3)], name).toEqual([false, true]);
    }
    // A power that counts nothing in hand is read as ever: Ghalta beside two Grizzly Bears costs {6}{G}{G}.
    const game = bare();
    for (const name of ["Grizzly Bears", "Grizzly Bears"]) spawn(game, name, A);
    lands(game, "Forest", 8);
    expect(offered(game, toHand(game, "Ghalta, Primal Hunger", A))).toBe(true);
  });

  it("Goreclaw, Terror of Qal Sisma: Maro cast from a hand of four is a 3/3 spell and costs its whole {2}{G}{G}", () => {
    const tapsFor = (others: number): number => {
      const game = bare();
      spawn(game, "Goreclaw, Terror of Qal Sisma", A);
      const forests = lands(game, "Forest", 4);
      const maro = toHand(game, "Maro", A);
      while (hand(game, A).length < others + 1) toHand(game, "Wastes", A);
      cast(game, maro);
      return forests.filter((id) => tapped(game, id)).length;
    };
    expect([tapsFor(3), tapsFor(4)]).toEqual([4, 2]);
  });

  it("Dusk Feaster, cast from the graveyard: delirium doesn't count the Feaster itself", () => {
    const cost = (...others: string[]): number => {
      for (let n = 0; n < 8; n += 1) {
        const game = bare();
        spawn(game, "Muldrotha, the Gravetide", A);
        for (const name of others) toGraveyard(game, name, A);
        lands(game, "Swamp", n);
        if (offered(game, toGraveyard(game, "Dusk Feaster", A))) return n;
      }
      return -1;
    };
    // {5}{B}{B}, {2} less with four card types: a land, an instant and an artifact, and the Feaster's own creature isn't there by then.
    expect([cost("Wastes", "Shock", "Sol Ring"), cost("Wastes", "Shock", "Sol Ring", "Grizzly Bears")]).toEqual([7, 5]);
  });

  it("Avatar of Woe, cast from the graveyard: ten creature cards in graveyards besides the Avatar", () => {
    const cheap = (creatures: number): boolean => {
      const game = bare();
      spawn(game, "Muldrotha, the Gravetide", A);
      for (let i = 0; i < creatures; i += 1) toGraveyard(game, "Grizzly Bears", B);
      lands(game, "Swamp", 2); // {6}{B}{B}, {6} less
      return offered(game, toGraveyard(game, "Avatar of Woe", A));
    };
    expect([cheap(9), cheap(10)]).toEqual([false, true]);
  });
});

describe("life a cost takes beside its mana isn't there for a painland to take (rules 601.2g, 119.4)", () => {
  const usable = (source: string, index: number, startingLife: number, ...others: string[]): boolean => {
    const { game } = table({ openingHandSize: 0, life: startingLife });
    const id = spawn(game, source, A);
    spawn(game, "Grizzly Bears", B);
    for (const name of others) spawn(game, name, A);
    return game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === id && o.abilityIndex === index);
  };

  it('Vilis, Broker of Blood: "{B}, Pay 2 life" off Caves of Koilos needs 4 life, off a Swamp 2', () => {
    const vilis = (startingLife: number, land: string): boolean => usable("Vilis, Broker of Blood", 0, startingLife, land);
    expect([vilis(2, "Caves of Koilos"), vilis(2, "Swamp"), vilis(4, "Caves of Koilos"), vilis(1, "Swamp")]).toEqual([false, true, true, false]);
  });

  it('War Room: "Pay life equal to the number of colors in your commanders\' color identity", its {3} off Ancient Tomb', () => {
    const offeredAt = (startingLife: number, ...others: string[]): boolean => {
      const { game } = table({ openingHandSize: 0, life: startingLife, commanders: ["Zur the Enchanter"] });
      const room = spawn(game, "War Room", A);
      for (const name of others) spawn(game, name, A);
      const index = registryOf(game).get("War Room").activated.findIndex((ability) => ability.cost.payLife !== undefined);
      return game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === room && o.abilityIndex === index);
    };
    // The Tomb deals 2: of 4 life that leaves 2, and the three colors want 3.
    expect([offeredAt(4, "Ancient Tomb", "Wastes"), offeredAt(4, "Wastes", "Wastes", "Wastes"), offeredAt(6, "Ancient Tomb", "Wastes")]).toEqual([false, true, true]);
  });

  it("Toxic Deluge: the X life is what the painland leaves", () => {
    const most = (land: string): number | undefined => {
      const { game } = table({ openingHandSize: 0, life: 6 });
      spawn(game, land, A);
      lands(game, "Wastes", 2);
      const deluge = toHand(game, "Toxic Deluge", A);
      const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === deluge);
      const maxX = offer?.kind === "cast-spell" ? offer.xCost?.maxX : undefined;
      if (maxX === undefined) return undefined;
      expect(game.canDispatch({ type: "cast-spell", player: A, card: deluge, targets: [], xValue: maxX })).toBeNull();
      expect(game.canDispatch({ type: "cast-spell", player: A, card: deluge, targets: [], xValue: maxX + 1 })).not.toBeNull();
      cast(game, deluge, { x: maxX });
      expect(life(game, A)).toBeGreaterThanOrEqual(0);
      return maxX;
    };
    expect([most("Swamp"), most("Caves of Koilos")]).toEqual([6, 4]);
  });
});

describe("which floating mana pays (rule 118.3a)", () => {
  const poolOf = (game: Game): string =>
    game.state.players[A].manaPool.flatMap((u) => Array<string>(u.count ?? 1).fill(u.type)).sort().join("");

  it("Savage Ventmaw: a land's {R}, lost as the step ends, pays for a Shock before the {R} that lasts", () => {
    const { game, a } = table({ openingHandSize: 0 });
    const ventmaw = spawn(game, "Savage Ventmaw", A);
    const [mountain, forest] = [spawn(game, "Mountain", A), spawn(game, "Forest", A)];
    const [shock, ornithopter] = [toHand(game, "Shock", A), toHand(game, "Lightning Strike", A)];
    lands(game, "Wastes", 1);
    a.declareAttackersFn = () => [{ attacker: ventmaw, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-attackers" && poolOf(game).length === 6 && s.priority.holder === A);
    expect(poolOf(game)).toBe("GGGRRR");
    activate(game, mountain, 0, { settle: false });
    cast(game, shock, { targets: [{ kind: "player", player: B }], settle: false });
    expect(game.state.players[A].manaPool.every((u) => u.persists === true)).toBe(true);
    // {1}{R}: the Forest's {G} pays the {1}, and one that lasts the {R}.
    activate(game, forest, 0, { settle: false });
    cast(game, ornithopter, { targets: [{ kind: "player", player: B }], settle: false });
    expect([poolOf(game), game.state.players[A].manaPool.every((u) => u.persists === true)]).toEqual(["GGGRR", true]);
  });
});

describe('"players can\'t sacrifice … to cast spells or activate abilities"', () => {
  it("Yasharn, Implacable Earth: Mount Doom's \"Sacrifice Mount Doom and a legendary artifact\" can't be paid", () => {
    const can = (...bobs: string[]): boolean => {
      const game = bare();
      const doom = spawn(game, "Mount Doom", A);
      spawn(game, "Mox Amber", A);
      for (const name of bobs) spawn(game, name, B);
      lands(game, "Swamp", 5);
      lands(game, "Mountain", 5);
      const index = registryOf(game).get("Mount Doom").activated.findIndex((ability) => ability.cost.sacrifice !== undefined);
      return game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === doom && o.abilityIndex === index);
    };
    expect([can(), can("Yasharn, Implacable Earth")]).toEqual([true, false]);
  });

  it("Angel of Jubilation: Fling (her ruling names it), a kicked Vicious Offering, a bargained Torch the Tower and Elder Deep-Fiend's emerge can't sacrifice a creature", () => {
    const offers = (spell: string, angel: boolean): string[] => {
      const game = bare();
      make(game, "Eldrazi Spawn Token", 1);
      if (angel) spawn(game, "Angel of Jubilation", B);
      spawn(game, "Craw Wurm", B);
      for (const land of ["Mountain", "Swamp", "Island"]) lands(game, land, 5);
      const card = toHand(game, spell, A);
      return game
        .legalActions(A)
        .flatMap((o) => (o.kind === "cast-spell" && o.card === card ? [o.via ?? (o.kicked === true ? "kicked" : "plain")] : []));
    };
    expect([offers("Fling", false), offers("Fling", true)]).toEqual([["plain"], []]);
    expect([offers("Village Rites", false), offers("Village Rites", true)]).toEqual([["plain"], []]);
    expect([offers("Vicious Offering", false).sort(), offers("Vicious Offering", true)]).toEqual([["kicked", "plain"], ["plain"]]);
    expect([offers("Torch the Tower", false).sort(), offers("Torch the Tower", true)]).toEqual([["kicked", "plain"], ["plain"]]);
    expect([offers("Elder Deep-Fiend", false).includes("emerge"), offers("Elder Deep-Fiend", true).includes("emerge")]).toEqual([true, false]);
  });
});

describe('Damping Sphere: "if a land is tapped for two or more mana, it produces {C} instead"', () => {
  it("Skycloud Expanse and Azorius Chancery tapped by hand make one {C}, as Cabal Coffers does", () => {
    const makes = (land: string, sphere = true): string => {
      const game = bare();
      if (sphere) spawn(game, "Damping Sphere", B);
      const id = spawn(game, land, A);
      game.state.objects[id].tapped = false;
      const wastes = spawn(game, "Wastes", A);
      if (land === "Skycloud Expanse") activate(game, wastes, 0, { settle: false });
      activate(game, id, registryOf(game).get(land).activated.findIndex((ability) => JSON.stringify(ability.effect).includes('"all"')), { settle: false });
      return game.state.players[A].manaPool.map((u) => u.type.repeat(u.count ?? 1)).sort().join("");
    };
    expect(["Skycloud Expanse", "Azorius Chancery"].map((land) => makes(land, false))).toEqual(["UW", "UW"]);
    expect(["Skycloud Expanse", "Azorius Chancery"].map((land) => makes(land))).toEqual(["C", "C"]);
  });

  it("Fellwar Stone finds no color in an opponent's Skycloud Expanse (rule 106.7)", () => {
    const colors = (sphere: boolean): number => {
      const game = bare();
      if (sphere) spawn(game, "Damping Sphere", B);
      spawn(game, "Skycloud Expanse", B);
      const stone = spawn(game, "Fellwar Stone", A);
      return game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === stone ? (o.manaColors ?? []) : [])).length;
    };
    expect([colors(false), colors(true)]).toEqual([2, 0]);
  });
});

describe("the mana another land has or could make", () => {
  const manaOf = (game: Game, id: ObjectId): string[] =>
    game.legalActions(A).flatMap((o) => (o.kind === "activate-ability" && o.source === id ? [(o.manaColors ?? [o.text]).join("")] : [])).sort();

  it("Manascape Refractor has a Blood Moon's Mountain's {R}, and what Blood Sun leaves a land", () => {
    const has = (...bobs: string[]): string[] => {
      const game = bare();
      const refractor = spawn(game, "Manascape Refractor", A);
      game.state.objects[refractor].tapped = false;
      for (const name of ["Canyon Slough", ...bobs]) spawn(game, name, B);
      return manaOf(game, refractor);
    };
    expect([has(), has("Blood Moon"), has("Blood Sun")]).toEqual([["{T}: Add {B}.", "{T}: Add {R}."], ["{T}: Add {R}."], ["{T}: Add {B}.", "{T}: Add {R}."]]);
  });

  it('Reflecting Pool, Exotic Orchard: "could produce" takes in a triggered ability, Crumbling Vestige\'s (rule 106.7)', () => {
    const pool = bare();
    const reflecting = spawn(pool, "Reflecting Pool", A);
    spawn(pool, "Crumbling Vestige", A);
    expect(manaOf(pool, reflecting)).toEqual(["B", "C", "G", "R", "U", "W"]);
    const orchard = bare();
    const exotic = spawn(orchard, "Exotic Orchard", A);
    spawn(orchard, "Crumbling Vestige", B);
    expect(manaOf(orchard, exotic)).toEqual(["B", "G", "R", "U", "W"]);
  });
});

describe("a card exiled face down has no mana value (rule 406.3a)", () => {
  it("Ulamog, the Defiler: \"the greatest mana value among cards in exile\"", () => {
    const enters = (hidden: "face down" | "foretold" | null): number => {
      const game = bare();
      toExile(game, "Grizzly Bears", B);
      const other = toExile(game, "Ghalta, Stampede Tyrant", A);
      if (hidden === "face down") game.state.objects[other].exiledFaceDown = { by: A } as never;
      if (hidden === "foretold") game.state.objects[other].foretold = true;
      return counters(game, enter(game, "Ulamog, the Defiler", A));
    };
    expect([enters(null), enters("face down"), enters("foretold")]).toEqual([8, 2, 2]);
  });

  it('Ashiok, Wicked Manipulator: "the total mana value of cards you own in exile"', () => {
    const game = bare();
    toExile(game, "Grizzly Bears", A);
    game.state.objects[toExile(game, "Ghalta, Stampede Tyrant", A)].exiledFaceDown = { by: A } as never;
    const ashiok = spawn(game, "Ashiok, Wicked Manipulator", A);
    const before = game.state.zones.perPlayer[B].library.length;
    loyalty(game, ashiok, -7, { atLeast: 7, targets: [{ kind: "player", player: B }] });
    expect(before - game.state.zones.perPlayer[B].library.length).toBe(2);
  });
});
