/**
 * `sparePool` on a cast or an activation: paid with what's untapped, the mana
 * already floating left where it is for something later in the same phase.
 * Which of their mana pays a cost is the player's own choice (rules 106.4,
 * 601.2g-h); the payer, left to itself, spends floating mana first. Where
 * what's untapped can't pay alone, the action is paid as it would be without
 * the mark, so it never makes one illegal.
 *
 * The case it was built for: Karolina Dean, Runaway's {W}{U}{B}{R}{G} floating,
 * a commander with tax to cast and its {W}{U}{B}{R}{G} power-up to pay after
 * (kept game ZYHGD turn 23, 2026-12-19). The commander took the five floating
 * mana, and the lands left had one source of black and green between them.
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, cast, counters, enter, lands, nextTurn, settle, spawn, table, toHand, zone } from "./harness.js";

/** Tap `land` for mana by hand: it floats. */
const tapForMana = (game: Game, land: ObjectId): void =>
  void game.dispatch({ type: "activate-ability", player: A, source: land, abilityIndex: 0, targets: [] });

const floating = (game: Game): string =>
  game.state.players[A].manaPool
    .map((unit) => unit.type)
    .sort()
    .join("");

const tapped = (game: Game, ids: readonly ObjectId[]): number => ids.filter((id) => game.state.objects[id].tapped).length;

describe("sparePool: a cost paid with what's untapped", () => {
  it("spends the floating mana first when the cast isn't marked", () => {
    const { game } = table();
    const [swamp] = lands(game, "Swamp", 1);
    const forests = lands(game, "Forest", 2);
    tapForMana(game, swamp);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(floating(game)).toBe("");
    expect(tapped(game, forests)).toBe(1);
  });

  it("taps the lands and leaves the floating mana where it is when it is", () => {
    const { game } = table();
    const [swamp] = lands(game, "Swamp", 1);
    const forests = lands(game, "Forest", 2);
    tapForMana(game, swamp);
    const bears = toHand(game, "Grizzly Bears");
    const action: Extract<Action, { type: "cast-spell" }> = { type: "cast-spell", player: A, card: bears, targets: [] };
    expect(game.sparesPool(action)).toBe(true);
    cast(game, bears, { sparePool: true, settle: false });
    expect(floating(game)).toBe("B");
    expect(tapped(game, forests)).toBe(2);
  });

  it("pays as usual where what's untapped can't pay alone", () => {
    const { game } = table();
    const [swamp] = lands(game, "Swamp", 1);
    const forests = lands(game, "Forest", 1);
    tapForMana(game, swamp);
    const bears = toHand(game, "Grizzly Bears");
    expect(game.sparesPool({ type: "cast-spell", player: A, card: bears, targets: [] })).toBe(false);
    cast(game, bears, { sparePool: true, settle: false });
    expect(zone(game, bears)).toBe("stack");
    expect(floating(game)).toBe("");
    expect(tapped(game, forests)).toBe(1);
  });

  it("has nothing to spare with no mana floating", () => {
    const { game } = table();
    const forests = lands(game, "Forest", 2);
    const bears = toHand(game, "Grizzly Bears");
    expect(game.sparesPool({ type: "cast-spell", player: A, card: bears, targets: [] })).toBe(false);
    cast(game, bears, { sparePool: true, settle: false });
    expect(tapped(game, forests)).toBe(2);
  });

  it("does the same for an activated ability", () => {
    const { game } = table();
    const mountains = lands(game, "Mountain", 2);
    const dragon = spawn(game, "Shivan Dragon");
    tapForMana(game, mountains[0]);
    const action: Extract<Action, { type: "activate-ability" }> = {
      type: "activate-ability",
      player: A,
      source: dragon,
      abilityIndex: 0,
      targets: [],
    };
    expect(game.sparesPool(action)).toBe(true);
    game.dispatch({ ...action, sparePool: true });
    expect(floating(game)).toBe("R");
    expect(tapped(game, mountains)).toBe(2);
  });

  it("keeps Karolina Dean's mana for Nick Fury's power-up, his own cost paid from the lands", () => {
    const { game } = table({ players: 2, commanders: ["Nick Fury, Agent of S.H.I.E.L.D."] });
    // Cast twice before: {4}{W} now (rule 903.8).
    game.state.players[A].commanderCastCounts = { "Nick Fury, Agent of S.H.I.E.L.D.": 2 } as never;
    enter(game, "Karolina Dean, Runaway");
    const paying = [...lands(game, "Plains", 2), ...lands(game, "Island", 2), ...lands(game, "Mountain", 1)];
    const signet = spawn(game, "Arcane Signet");
    // Round to her next first main phase: {W}{U}{B}{R}{G}, not for spells from hand.
    nextTurn(game);
    nextTurn(game);
    settle(game);
    expect(floating(game)).toBe("BGRUW");
    const nick = game.state.zones.shared.command.find((id) => game.state.objects[id].cardName.startsWith("Nick Fury"))!;

    // Unmarked, his cost takes the five floating mana, and the lands left
    // have one source of black and green between them: no power-up.
    const usual = Game.fromSnapshot(game.snapshot(), { registry: game.registry });
    usual.dispatch({ type: "cast-spell", player: A, card: nick, targets: [] });
    usual.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect(usual.state.players[A].manaPool).toHaveLength(0);
    expect(usual.legalActions(A).some((a) => a.kind === "activate-ability" && a.source === nick)).toBe(false);

    cast(game, nick, { sparePool: true });
    expect(zone(game, nick)).toBe("battlefield");
    expect(floating(game)).toBe("BGRUW");
    expect(tapped(game, paying)).toBe(5);
    expect(game.state.objects[signet].tapped).toBe(false);
    // {W} less on the turn he entered (rule 702.193a): the four other colours.
    game.dispatch({ type: "activate-ability", player: A, source: nick, abilityIndex: 0, targets: [] });
    settle(game);
    expect(counters(game, nick)).toBe(2);
    expect(floating(game)).toBe("W");
    expect(game.state.objects[signet].tapped).toBe(false);
  });
});

describe("keepUntapped: a payment that leaves the named permanents alone", () => {
  it("taps a mana creature when the cast isn't marked, and the lands when it is", () => {
    const usual = table();
    const elves = spawn(usual.game, "Llanowar Elves");
    const forests = lands(usual.game, "Forest", 2);
    const bears = toHand(usual.game, "Grizzly Bears");
    cast(usual.game, bears, { settle: false });
    // Whatever the payer likes: one of the three sources stays.
    expect(tapped(usual.game, [elves, ...forests])).toBe(2);

    const { game } = table();
    const kept = spawn(game, "Llanowar Elves");
    const paying = lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"), { keepUntapped: [kept], settle: false });
    expect(game.state.objects[kept].tapped).toBe(false);
    expect(tapped(game, paying)).toBe(2);
  });

  it("taps what it names all the same where the payment needs it", () => {
    const { game } = table();
    const elves = spawn(game, "Llanowar Elves");
    lands(game, "Forest", 1);
    const bears = toHand(game, "Grizzly Bears");
    cast(game, bears, { keepUntapped: [elves], settle: false });
    expect(zone(game, bears)).toBe("stack");
    expect(game.state.objects[elves].tapped).toBe(true);
  });

  it("pays for Sunblast Angel with lands, so Helga isn't tapped as it enters", () => {
    const { game } = table();
    const helga = spawn(game, "Helga, Skittish Seer");
    lands(game, "Plains", 6);
    const angel = toHand(game, "Sunblast Angel");
    // Left to itself the payer taps Helga, whose mana only creature spells may
    // spend, and the Angel destroys her as a tapped creature.
    const usual = Game.fromSnapshot(game.snapshot(), { registry: game.registry });
    usual.dispatch({ type: "cast-spell", player: A, card: angel, targets: [] });
    usual.advanceUntil((s) => s.zones.shared.stack.length === 0);
    expect(usual.state.objects[helga].zone).not.toBe("battlefield");

    cast(game, angel, { keepUntapped: [helga] });
    expect(zone(game, angel)).toBe("battlefield");
    expect(zone(game, helga)).toBe("battlefield");
  });
});
