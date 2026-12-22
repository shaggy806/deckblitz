/**
 * The engine's own order for one player's simultaneous triggers
 * (`trigger-order.ts`, rule 603.3b): what adds to something resolves before
 * what reads it, a self-sacrifice last, and the rest in the order they
 * triggered. Placement order is returned — the first placed resolves last —
 * so these read it back as resolution order.
 */

import { describe, expect, it } from "vitest";

import { triggerOrderConflict, triggerOrderFacts, triggerPlacementOrder } from "../trigger-order.js";

/** Abilities shaped as the pool authors them, reduced to what's read. */
const ability = (effect: object, extra: object = {}) => ({ trigger: { on: "x" }, targets: [], effect, ...extra });

const DRAW = ability({ kind: "draw", amount: 1 });
const SCRY = ability({ kind: "scry", amount: 2 });
const DISCARD = ability({ kind: "discard", amount: 1, who: "you" });
const TOKEN = ability({ kind: "create-token", token: "Dragon" });
const COUNT_DRAGONS = ability({ kind: "damage", amount: { countOf: { subtype: "Dragon", controlledBy: "you" } } });
const PUMP_ALL = ability({ kind: "modify-pt-all", power: 1, toughness: 1 });
const DOUBLE_OWN_POWER = ability({ kind: "modify-pt", target: "source", power: { powerOf: "source", doubling: true } });
const ADD_COUNTER = ability({ kind: "add-counter", target: "source", counter: "+1/+1", amount: 1 });
const DOUBLE_COUNTERS = ability({ kind: "double-counters", target: "source" });
const HELLBENT_DRAIN = ability({ kind: "lose-life", amount: 2 }, { if: { kind: "hand-size", atMost: 0 } });
const SACRIFICE_SELF = ability({ kind: "sacrifice-source" });
const GAIN_LIFE = ability({ kind: "gain-life", amount: 3 });
const AT_FORTY = ability({ kind: "win-game" }, { if: { kind: "life-total", atLeast: 40 } });
const PLAIN = ability({ kind: "tap", target: "source" });
/** "Sacrifice it at the beginning of the next end step", as it is made. */
const EXPIRES = { sourceName: "Sneak Attack", targets: [], effect: { kind: "sacrifice-target", target: 0 } };
const EXPIRE_ALL = { ...EXPIRES, effect: { kind: "for-each-target", from: 0, effect: { kind: "exile", target: 0 } } };

/** Resolution order — the top of the stack first — of `abilities`, given in
 * the order they triggered. */
const resolution = (abilities: readonly object[], first: readonly boolean[] = []): number[] =>
  triggerPlacementOrder(abilities.map(triggerOrderFacts), first).reverse();

describe("the engine's own trigger order", () => {
  it("makes a token before a trigger counts the tokens, whichever triggered first", () => {
    expect(resolution([TOKEN, COUNT_DRAGONS])).toEqual([0, 1]);
    expect(resolution([COUNT_DRAGONS, TOKEN])).toEqual([1, 0]);
  });

  it("pumps before a doubling, whichever triggered first (Canyon Jerboa and Tifa Lockhart)", () => {
    expect(resolution([DOUBLE_OWN_POWER, PUMP_ALL])).toEqual([1, 0]);
    expect(resolution([PUMP_ALL, DOUBLE_OWN_POWER])).toEqual([0, 1]);
  });

  it("adds a counter before doubling the counters", () => {
    expect(resolution([DOUBLE_COUNTERS, ADD_COUNTER])).toEqual([1, 0]);
  });

  it("scries before drawing, and draws before discarding", () => {
    expect(resolution([DRAW, SCRY])).toEqual([1, 0]);
    expect(resolution([DISCARD, DRAW, SCRY])).toEqual([2, 1, 0]);
  });

  it("takes away what was only there for the turn after the others have used it", () => {
    const sacrifice = ability({ kind: "each-player-may", who: "you", options: [{ sacrifice: { type: "creature" } }] });
    expect(resolution([EXPIRES, sacrifice])).toEqual([1, 0]);
    expect(resolution([EXPIRE_ALL, PLAIN])).toEqual([1, 0]);
    expect(resolution([EXPIRE_ALL, EXPIRES, DRAW])).toEqual([2, 1, 0]);
  });

  it("takes it away first for one that counts what died, or a graveyard", () => {
    const perDeath = ability({ kind: "create-token", token: "Treasure", count: { creaturesDiedThisTurn: "you" } });
    const threshold = ability({ kind: "draw", amount: 1 }, { if: { kind: "count", zone: "graveyard", atLeast: 7 } });
    expect(resolution([EXPIRES, perDeath])).toEqual([0, 1]);
    expect(resolution([threshold, EXPIRES])).toEqual([1, 0]);
    // And what may use it goes ahead of both.
    const sacrifice = ability({ kind: "each-player-may", who: "you", options: [{ sacrifice: { type: "creature" } }] });
    expect(resolution([perDeath, EXPIRES, sacrifice])).toEqual([2, 1, 0]);
    // Skeletal Swarming's "if a creature died this turn", read as it resolves.
    const ifDied = ability({ kind: "create-token", token: "Skeleton Token", count: { ifCondition: { kind: "creature-died-this-turn" }, then: 2, else: 1 } });
    expect(resolution([ifDied, EXPIRES])).toEqual([1, 0]);
  });

  it("isn't put first by a target in a graveyard, chosen before anything resolves", () => {
    // Spirit-Sister's Call: a card in the graveyard for a permanent sacrificed.
    const call = {
      ...ability({ kind: "each-player-may", who: "you", options: [{ sacrifice: { sharesCardTypeWith: 0 } }] }),
      targets: [{ kind: "card-in-graveyard", whose: "you" }],
    };
    expect(resolution([EXPIRES, call])).toEqual([1, 0]);
  });

  it("is nothing taken away where the card comes back from a graveyard", () => {
    // Liesa, Forgotten Archangel: as things happened, whatever is beside it.
    const back = { ...EXPIRES, effect: { kind: "return-to-hand", target: "trigger-object", from: "graveyard" } };
    expect(resolution([back, PLAIN])).toEqual(resolution([PLAIN, PLAIN]));
    expect(resolution([PLAIN, back])).toEqual(resolution([PLAIN, PLAIN]));
  });

  it("draws before choosing a creature card from the hand to put onto the battlefield", () => {
    const putFromHand = ability({ kind: "look-and-choose", zone: "hand", min: 0, max: 1, destination: "battlefield" });
    expect(resolution([DRAW, putFromHand])).toEqual([0, 1]);
    expect(resolution([putFromHand, DRAW])).toEqual([1, 0]);
  });

  it("checks for an empty hand before drawing", () => {
    expect(resolution([DRAW, HELLBENT_DRAIN])).toEqual([1, 0]);
  });

  it("gains life before checking for 40 or more", () => {
    expect(resolution([AT_FORTY, GAIN_LIFE])).toEqual([1, 0]);
  });

  it("sacrifices its own source last, and keeps a stackFirst ability last", () => {
    expect(resolution([SACRIFICE_SELF, DRAW, PLAIN])).toEqual([2, 1, 0]);
    expect(resolution([PLAIN, DRAW], [true, false])).toEqual([1, 0]);
  });

  it("keeps the order they triggered when nothing ties them (the last triggered resolves first)", () => {
    expect(resolution([PLAIN, DRAW, GAIN_LIFE])).toEqual([2, 1, 0]);
  });

  it("falls back to the order they triggered in a cycle", () => {
    // Each gives what the next one wants more of: hand → library → pt → hand.
    const a = ability({ kind: "draw", amount: 1 }); // gives hand, wants library
    const b = ability({ kind: "scry", amount: 1, n: { powerOf: "source" } }); // gives library, wants pt
    const c = ability({ kind: "modify-pt", target: "source", power: { cardsInHand: "you" } }); // gives pt, wants hand
    const order = resolution([a, b, c]);
    expect([...order].sort()).toEqual([0, 1, 2]);
  });
});

describe("when the order is the player's to choose (`triggerOrderConflict`)", () => {
  const item = (name: string, a: object) => ({ name, facts: triggerOrderFacts(a), first: false });
  const noHand = () => [];
  const PROLIFERATE = ability({ kind: "proliferate" });

  it("names two triggers that each change what the other uses", () => {
    expect(triggerOrderConflict([item("Proliferator", PROLIFERATE), item("Doubler", DOUBLE_COUNTERS)], noHand)).toMatch(
      /Proliferator and Doubler each change what the other uses/,
    );
  });

  it("finds none where the engine's order settles it", () => {
    expect(triggerOrderConflict([item("Tifa", DOUBLE_OWN_POWER), item("Jerboa", PUMP_ALL)], noHand)).toBeNull();
    expect(triggerOrderConflict([item("Scryer", SCRY), item("Drawer", DRAW)], noHand)).toBeNull();
  });

  it("leaves out a trigger that resolves last anyway", () => {
    expect(
      triggerOrderConflict([{ ...item("Proliferator", PROLIFERATE), first: true }, item("Doubler", DOUBLE_COUNTERS)], noHand),
    ).toBeNull();
  });
});
