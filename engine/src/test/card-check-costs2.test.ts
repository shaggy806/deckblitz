import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, activate, cast, checkStateBased, enter, hand, lands, named, settle, spawn, table, toHand, toStep, tokensNamed, zone } from "./harness.js";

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
