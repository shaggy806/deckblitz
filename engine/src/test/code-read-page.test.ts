/**
 * What the 2026-12-23 read of the code found on the way from the engine to
 * the page: the question a player's own triggers are ordered by, and what a
 * room keeps the declare-blockers window for.
 */
import { describe, expect, it } from "vitest";

import { invalidateComputedCache } from "../characteristics.js";
import { A, B, cast, lands, pt, spawn, table, toGraveyard, toHand } from "./harness.js";

describe("ordering your triggers only when it matters (rule 603.3b)", () => {
  /** Alice plays a Forest under `mine`, asked only when the order matters:
   * the names in each question put to her. */
  const landfall = (mine: readonly string[]): string[][] => {
    const { game, a } = table();
    for (const name of mine) spawn(game, name);
    game.setOrdersOwnTriggers(A, "when-it-matters");
    const asked: string[][] = [];
    a.orderTriggersFn = (_view, triggers) => {
      asked.push(triggers.map((t) => t.cardName));
      return triggers.map((_, i) => i);
    };
    game.dispatch({ type: "play-land", player: A, card: toHand(game, "Forest") });
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null);
    return asked;
  };

  it("doesn't ask which of two copies of one ability goes first (two Evolution Sages)", () => {
    expect(landfall(["Evolution Sage", "Evolution Sage", "Courser of Kruphix"])).toEqual([]);
  });

  it("resolves the smaller creature's evolve first, so both of two that enter together count (rule 702.100a)", () => {
    // The one pair of copies whose order matters with nothing to ask about: each compares its creature
    // with the evolving one as it resolves. A 1/1 past Grizzly Bears is still smaller than Hill Giant.
    const evolved = (...back: readonly string[]): { power: number; toughness: number } => {
      const { game } = table();
      const evolver = spawn(game, "Experiment One");
      for (const name of back) toGraveyard(game, name);
      lands(game, "Swamp", 9);
      cast(game, toHand(game, "Rise of the Dark Realms"));
      return pt(game, evolver);
    };
    expect(evolved("Hill Giant", "Grizzly Bears")).toEqual({ power: 3, toughness: 3 });
    expect(evolved("Grizzly Bears", "Hill Giant")).toEqual({ power: 3, toughness: 3 });
    // By whichever is further ahead: Wall of Omens (0/4) is three past it by its toughness.
    expect(evolved("Hill Giant", "Wall of Omens", "Grizzly Bears")).toEqual({ power: 4, toughness: 4 });
    expect(evolved("Grizzly Bears", "Wall of Omens", "Hill Giant")).toEqual({ power: 4, toughness: 4 });
  });
});

/**
 * The declare-blockers window a room keeps for a player with something to do
 * in the combat (`Game.canChangeCombat`): Boros Charm in hand was passed over
 * where a plain "target creature gains double strike" was kept.
 */
describe("whether a player could change a combat", () => {
  /** Alice's main phase with `mine` untapped on her side, `hand` in her hand
   * and `theirs` on bob's side: whether she could. */
  const could = (mine: readonly string[], hand: readonly string[] = [], theirs: readonly string[] = ["Grizzly Bears"]): boolean => {
    const { game } = table({ openingHandSize: 0 });
    for (const name of mine) spawn(game, name);
    for (const name of theirs) spawn(game, name, B);
    for (const name of hand) toHand(game, name);
    invalidateComputedCache();
    return game.canChangeCombat(A);
  };

  it("counts a modal spell by the modes it could be cast with", () => {
    expect(could(["Mountain", "Plains"], ["Boros Charm"])).toBe(true);
    expect(could(["Island", "Island", "Island", "Island"], ["Cryptic Command"])).toBe(true);
    expect(could(["Mountain", "Swamp", "Swamp"], ["Kolaghan's Command"])).toBe(true);
    expect(could(["Mountain", "Mountain"], ["Abrade"])).toBe(true);
  });

  it("counts a spree spell by the modes there is mana for (rule 702.172a, Great Train Heist)", () => {
    // {R} and its {R} mode, a Treasure for each creature that connects; its {2} mode pumps.
    expect(could(["Mountain", "Mountain"], ["Great Train Heist"])).toBe(false);
    expect(could(["Mountain", "Mountain", "Mountain"], ["Great Train Heist"])).toBe(true);
  });

  it("doesn't count one whose only mode for a combat has nothing to aim at (Izzet Charm's 2 damage)", () => {
    expect(could(["Island", "Mountain"], ["Izzet Charm"])).toBe(true);
    expect(could(["Island", "Mountain"], ["Izzet Charm"], [])).toBe(false);
  });

  it("counts a half or an Adventure by its own text, the one it's offered as", () => {
    // Dispersal returns a permanent of each opponent's; Discovery only surveils.
    expect(could(["Island", "Island", "Island", "Swamp", "Swamp"], ["Discovery // Dispersal"])).toBe(true);
    expect(could(["Island", "Swamp"], ["Discovery // Dispersal"])).toBe(false);
    // Revel in Silence, where there's no mana for Flamescroll Celebrant.
    expect(could(["Plains", "Plains"], ["Flamescroll Celebrant"])).toBe(true);
  });

  it("counts a cast for sneak, which can only be made there (rule 702.190a, Kitsune's Technique)", () => {
    /** Alice's Grizzly Bears attack, with mana for the technique's sneak cost
     * alone. Blocked, they can't be returned to pay it. */
    const sneaking = (blocked: boolean): boolean => {
      const { game, a, b } = table({ openingHandSize: 0 });
      const attacker = spawn(game, "Grizzly Bears");
      const blocker = spawn(game, "Wall of Omens", B);
      for (const name of ["Island", "Island"]) spawn(game, name);
      toHand(game, "Kitsune's Technique");
      a.declareAttackersFn = () => [{ attacker, defender: B }];
      if (blocked) b.declareBlockersFn = () => [{ blocker, attacker }];
      game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A);
      return game.canChangeCombat(A);
    };
    expect(sneaking(false)).toBe(true);
    expect(sneaking(true)).toBe(false);
  });

  it("counts turning up a face-down creature that fights, and one at home by what that sets off (rule 702.37e)", () => {
    /** `name` face down on Alice's side with `mana` to turn it up, attacking
     * or at home beside an attack: whether she could. */
    const turning = (name: string, mana: readonly string[], fights: boolean): boolean => {
      const { game, a } = table({ openingHandSize: 0 });
      lands(game, "Wastes", 3);
      const card = toHand(game, name);
      cast(game, card, { via: "face-down" });
      game.state.objects[card].summoningSick = false;
      const bears = spawn(game, "Grizzly Bears");
      for (const land of mana) spawn(game, land);
      a.declareAttackersFn = () => [{ attacker: fights ? card : bears, defender: B }];
      game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A);
      return game.canChangeCombat(A);
    };
    // Unblocked, Exalted Angel is a 4/5 for {2}{W}{W}.
    const plains = ["Plains", "Plains", "Plains", "Plains"];
    expect(turning("Exalted Angel", plains, true)).toBe(true);
    expect(turning("Exalted Angel", plains.slice(1), true)).toBe(false);
    expect(turning("Exalted Angel", plains, false)).toBe(false);
    // "When this creature is turned face up, all creatures get -X/-X until end of turn."
    expect(turning("Bane of the Living", ["Swamp", "Swamp", "Swamp"], false)).toBe(true);
  });

  it("counts a card cycled for what that does (Decree of Pain), not for the draw alone", () => {
    expect(could(Array<string>(5).fill("Swamp"), ["Decree of Pain"])).toBe(true);
    expect(could(["Forest", "Forest"], ["Barkhide Mauler"])).toBe(false);
  });

  it("counts every way of preventing combat damage", () => {
    expect(could(["Plains", "Swamp", "Swamp", "Swamp", "Swamp"], ["Inkshield"])).toBe(true);
    expect(could(["Forest", "Forest", "Forest"], ["Obscuring Haze"])).toBe(true);
    expect(could(["Plains"], ["Ethereal Haze"])).toBe(true);
    expect(could(["Swamp"], ["Darkness"])).toBe(true);
    // And ending the turn, with no combat damage step at all (rule 724.1).
    expect(could(Array<string>(6).fill("Island"), ["Time Stop"])).toBe(true);
  });

  it("counts creatures made another size, and one that adapts or trades its power for life", () => {
    expect(could(["Island", "Island", "Island"], ["Flatline"])).toBe(true);
    // "Each creature target player controls … becomes a blue Frog": the target is a player.
    expect(could(["Island", "Island", "Island"], ["Polymorphist's Jest"])).toBe(true);
    expect(could(["Mirror Entity", "Plains", "Plains"])).toBe(true);
    expect(could(["Aeromunculus", "Forest", "Island", "Island", "Island"])).toBe(true);
    expect(could(["Evra, Halcyon Witness", "Plains", "Plains", "Plains", "Plains"])).toBe(true);
  });

  it("counts a creature becoming something bigger only while it fights: no crew, no land at home", () => {
    expect(could(["Mutavault", "Forest"])).toBe(false);
    expect(could(["Smuggler's Copter", "Grizzly Bears"])).toBe(false);
    expect(could(["Figure of Destiny", "Mountain"])).toBe(false);
    // Attacking, Figure of Destiny's "becomes a 2/2" is one more damage.
    const { game, a } = table({ openingHandSize: 0 });
    const figure = spawn(game, "Figure of Destiny");
    spawn(game, "Mountain");
    spawn(game, "Mutavault");
    a.declareAttackersFn = () => [{ attacker: figure, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A);
    expect(game.canChangeCombat(A)).toBe(true);
    // Its colour alone is nothing to a combat, nor a keyword taken away.
    expect(could(["Ancient Kavu", "Forest", "Forest"])).toBe(false);
    expect(could(["Shadowspear", "Forest"])).toBe(false);
    expect(could(["Arcane Lighthouse", "Forest"])).toBe(false);
  });
});
