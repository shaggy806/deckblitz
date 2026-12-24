// The auto-payer and mana abilities that tap other permanents as their cost
// (`Game.tapCostManaSources`): Relic of Legends' "Tap an untapped legendary
// creature you control: Add one mana of any color", Springleaf Drum's "{T},
// Tap an untapped creature you control", Heritage Druid's three Elves. A bug
// report, 2026-11-20: with Relic of Legends' only mana in a legend, a spell it
// paid for wasn't offered, so the window read as mana-only and was passed.
import { describe, expect, it } from "vitest";

import { A, activate, cast, ref, spawn, table, toHand, toStep, B } from "./harness.js";

const offered = (game: ReturnType<typeof table>["game"], card: string): boolean =>
  game.legalActions(A).some((o) => o.kind === "cast-spell" && game.state.objects[o.card]?.zone === "hand" &&
    game.state.objects[o.card].cardName === card);

const tapped = (game: ReturnType<typeof table>["game"], id: ReturnType<typeof spawn>): boolean =>
  game.state.objects[id].tapped === true;

describe("mana abilities that tap other permanents, in a payment", () => {
  it("Relic of Legends: a legend's tap pays for an instant, and the window isn't mana-only", () => {
    const { game } = table({ step: "end" });
    spawn(game, "Relic of Legends", A, { tapped: true });
    const legend = spawn(game, "Thrasios, Triton Hero");
    const bolt = toHand(game, "Lightning Bolt");
    expect(offered(game, "Lightning Bolt")).toBe(true);
    expect(game.isDeadForMana(A)).toBe(false);
    cast(game, bolt, { targets: [ref(B)] });
    expect(game.state.objects[legend].tapped).toBe(true);
    expect(game.state.players[B].life).toBe(17);
  });

  it("Relic of Legends: its own {T} and a legend's tap pay two", () => {
    const { game } = table();
    const relic = spawn(game, "Relic of Legends");
    const legend = spawn(game, "Thrasios, Triton Hero");
    const card = toHand(game, "Think Twice");
    expect(offered(game, "Think Twice")).toBe(true);
    cast(game, card);
    expect(game.state.objects[relic].tapped).toBe(true);
    expect(game.state.objects[legend].tapped).toBe(true);
  });

  it("two Relics share one legend: one mana, not two", () => {
    const { game } = table();
    spawn(game, "Relic of Legends", A, { tapped: true });
    spawn(game, "Relic of Legends", A, { tapped: true });
    spawn(game, "Thrasios, Triton Hero");
    toHand(game, "Think Twice");
    expect(offered(game, "Think Twice")).toBe(false);
  });

  it("Springleaf Drum taps a summoning-sick creature (rule 302.6) along with itself", () => {
    const { game } = table();
    const drum = spawn(game, "Springleaf Drum");
    const bears = spawn(game, "Grizzly Bears", A, { sick: true });
    const bolt = toHand(game, "Lightning Bolt");
    cast(game, bolt, { targets: [ref(B)] });
    expect(game.state.objects[drum].tapped).toBe(true);
    expect(game.state.objects[bears].tapped).toBe(true);
  });

  it("a creature that taps for its own mana isn't also the Drum's: one mana in all", () => {
    const { game } = table();
    spawn(game, "Springleaf Drum");
    spawn(game, "Llanowar Elves");
    toHand(game, "Grizzly Bears");
    expect(offered(game, "Grizzly Bears")).toBe(false);
  });

  it("Heritage Druid taps three Elves cast this turn for {G}{G}{G}", () => {
    const { game } = table();
    const elves = [0, 1, 2].map(() => spawn(game, "Llanowar Elves", A, { sick: true }));
    spawn(game, "Heritage Druid", A, { sick: true });
    const courser = toHand(game, "Centaur Courser");
    expect(offered(game, "Centaur Courser")).toBe(true);
    cast(game, courser);
    expect(game.state.objects[courser].zone).toBe("battlefield");
    // Druid is an Elf too: three of the four are tapped.
    const tapped = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped);
    expect(tapped.length).toBe(3);
    expect(elves.length).toBe(3);
  });

  it("the window outside a main phase stays open once there's a spell to cast", () => {
    const { game } = table();
    toStep(game, "end");
    spawn(game, "Relic of Legends", A, { tapped: true });
    spawn(game, "Thrasios, Triton Hero");
    expect(game.isDeadForMana(A)).toBe(true);
    toHand(game, "Lightning Bolt");
    expect(game.isDeadForMana(A)).toBe(false);
  });
});

describe("what a tap-cost mana ability taps, beside the rest of the payment", () => {
  it("Holdout Settlement pays generic with its plain {C}, the creature left alone", () => {
    const { game } = table();
    const land = spawn(game, "Holdout Settlement");
    const bears = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Sol Ring"));
    expect(tapped(game, land)).toBe(true);
    expect(tapped(game, bears)).toBe(false);
  });

  it("a land pays before the Drum taps a creature", () => {
    const { game } = table();
    const drum = spawn(game, "Springleaf Drum");
    const bears = spawn(game, "Grizzly Bears");
    const mountain = spawn(game, "Mountain");
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect(tapped(game, mountain)).toBe(true);
    expect(tapped(game, drum)).toBe(false);
    expect(tapped(game, bears)).toBe(false);
  });

  // Rule 118.3: a permanent that's already tapped can't be tapped to pay a
  // cost, so one creature can't pay its own {T} and the Drum's.
  it("the Drum can't tap the creature whose own {T} is the ability's cost", () => {
    const { game } = table();
    spawn(game, "Springleaf Drum");
    const druid = spawn(game, "Hermit Druid");
    expect(() => activate(game, druid, 0)).toThrow(/cannot pay/);
  });

  // The Drum's creature is picked before the payment is known: the Druid, as
  // the first one there. Paying the Druid's own {G}, {T} picks again around it.
  it("the Drum taps another creature when the first is the ability's own {T}", () => {
    const { game } = table();
    const drum = spawn(game, "Springleaf Drum");
    const druid = spawn(game, "Hermit Druid");
    const bears = spawn(game, "Grizzly Bears");
    activate(game, druid, 0);
    expect(tapped(game, drum)).toBe(true);
    expect(tapped(game, druid)).toBe(true);
    expect(tapped(game, bears)).toBe(true);
  });

  it("convoke: the Drum taps the creature convoke didn't", () => {
    const { game } = table();
    const drum = spawn(game, "Springleaf Drum");
    const first = spawn(game, "Grizzly Bears");
    const second = spawn(game, "Grizzly Bears");
    spawn(game, "Mountain");
    spawn(game, "Mountain");
    // {2}{R}{R}: two Mountains, the first Bears convoked, the Drum for the last.
    cast(game, toHand(game, "Stoke the Flames"), { targets: [ref(B)], convoke: [{ creature: first }] });
    expect(tapped(game, drum)).toBe(true);
    expect(tapped(game, first)).toBe(true);
    expect(tapped(game, second)).toBe(true);
    expect(game.state.players[B].life).toBe(16);
  });

  it("convoke: with one creature, convoked, the Drum has nothing to tap", () => {
    const { game } = table();
    spawn(game, "Springleaf Drum");
    const only = spawn(game, "Grizzly Bears");
    spawn(game, "Mountain");
    spawn(game, "Mountain");
    const stoke = toHand(game, "Stoke the Flames");
    expect(() => cast(game, stoke, { targets: [ref(B)], convoke: [{ creature: only }] })).toThrow(/cannot pay/);
  });
});

describe("whom a tap-cost mana ability taps, where something else would pay with them (rules 601.2g, 702.51a)", () => {
  /** Whether `card` is offered off `names` alone; then cast, and which of them it tapped. */
  const castOff = (names: readonly string[], card: string): readonly string[] | null => {
    const { game } = table();
    const ids = names.map((name) => spawn(game, name));
    const spell = toHand(game, card);
    if (!offered(game, card)) return null;
    cast(game, spell);
    expect(game.state.players[A].manaPool).toEqual([]);
    return names.filter((_, i) => tapped(game, ids[i]));
  };

  it("Springleaf Drum beside convoke: it taps a creature whose color isn't wanted, not the green one that has just arrived", () => {
    // {X}{G}{W}: the Elves convoke for {G}, the Drum taps the Corpse for {W}; the lands and the Merfolk pay for X.
    const { game } = table();
    for (const name of ["Springleaf Drum", "Walking Corpse", "Swamp", "Mountain", "Coral Merfolk"]) spawn(game, name);
    spawn(game, "Llanowar Elves", A, { sick: true });
    const colossus = toHand(game, "Worldsoul Colossus");
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === colossus);
    expect(offer?.kind === "cast-spell" ? offer.xCost?.maxX : null).toBe(3);
  });

  it("Grand Architect: two blue creatures make {C}{C} each for an artifact spell, rather than one of them the Drum's one", () => {
    // Iron Myr and Alloy Myr make the other two; the Drum has nobody left to tap.
    expect(castOff(["Springleaf Drum", "Coral Merfolk", "Iron Myr", "Alloy Myr", "Grand Architect"], "Wurmcoil Engine")).toEqual([
      "Coral Merfolk",
      "Iron Myr",
      "Alloy Myr",
      "Grand Architect",
    ]);
  });

  it("Revelsong Horn: the creature Springleaf Drum taps for its {1} isn't there to be tapped as its cost too", () => {
    const horn = (...names: readonly string[]): boolean => {
      const { game } = table();
      const [id] = ["Revelsong Horn", "Springleaf Drum", ...names].map((name) => spawn(game, name));
      return game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === id);
    };
    expect(horn("Grizzly Bears")).toBe(false);
    expect(horn("Grizzly Bears", "Llanowar Elves")).toBe(true);
  });

  it("waterbend {X}: Springleaf Drum taps for it, the creature it would tap too, and Gilded Lotus makes its three", () => {
    // Katara, the Drum and two Copters are {4}, the Lotus {3}.
    const { game } = table();
    for (const name of ["Gilded Lotus", "Springleaf Drum", "Smuggler's Copter", "Smuggler's Copter"]) spawn(game, name);
    const katara = spawn(game, "Katara, Water Tribe's Hope");
    const offer = game.legalActions(A).find((o) => o.kind === "activate-ability" && o.source === katara);
    expect(offer?.kind === "activate-ability" ? offer.xCost?.maxX : null).toBe(7);
  });

  it("two Springleaf Drums beside improvise: one pays {1}, the other taps the creature", () => {
    // {3}{R}: Ancient Tomb's {C}{C}, a Drum for {1}, the other Drum and the Corpse for {R}.
    const { game } = table();
    const ids = ["Walking Corpse", "Springleaf Drum", "Springleaf Drum", "Ancient Tomb"].map((name) => spawn(game, name));
    const brawler = toHand(game, "Sweatworks Brawler");
    expect(offered(game, "Sweatworks Brawler")).toBe(true);
    cast(game, brawler, { convoke: [{ creature: ids[1] }], settle: false });
    expect(ids.every((id) => tapped(game, id))).toBe(true);
  });
});
