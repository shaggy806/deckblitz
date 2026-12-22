/**
 * Planes and phenomena that act on the planar deck itself or change the turn's structure
 * (rule 901, `docs/plans/planechase.md`), each played through the planar die and the turn.
 * "You" is the planar controller (901.6), alice on her turn.
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import type { Game } from "../game.js";
import { createRng, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  D,
  cast,
  counters,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  nextTurn,
  pickPermanents,
  pt,
  quiet,
  registryOf,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  toStep,
  zone,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

/** The active player rolls the planar die (rule 901.9), the game's random stream set so it comes
 * up `face`; then everything settles, unless `settle: false`. */
function roll(game: Game, face: PlanarFace, opts: { settle?: boolean } = {}): void {
  let seed = 1;
  while (planarFace(1 + Math.floor(createRng(seed).next() * 6)) !== face) seed += 1;
  const rng = createRng(seed);
  (game as unknown as { rng: Rng }).rng = rng;
  game.state.rngState = rng.seed;
  game.dispatch({ type: "roll-planar-die", player: activePlayerOf(game.state) });
  const rolled = game.state.eventLog.findLast((e) => e.type === "dice-rolled");
  expect(rolled?.type === "dice-rolled" ? rolled.planar : undefined).toBe(face);
  if (opts.settle !== false) settle(game);
}

/** The steps begun while `run` runs, in order. */
const stepsOf = (game: Game, run: () => void): string[] => {
  const from = game.state.eventLog.length;
  run();
  return game.state.eventLog.slice(from).flatMap((e) => (e.type === "step-began" ? [e.step] : []));
};

/** The players whose turns come next, `n` of them. */
const nextTurns = (game: Game, n: number): PlayerId[] =>
  Array.from({ length: n }, () => {
    nextTurn(game);
    return activePlayerOf(game.state);
  });

/** A {0} instant with `effect`, in `player`'s hand — a table with its own registry. */
function testSpell(game: Game, name: string, effect: Parameters<typeof defineCard>[0]["effect"], player: PlayerId = A) {
  if (!registryOf(game).has(name)) {
    registryOf(game).register(defineCard({ name, manaCost: "{0}", colors: [], types: ["instant"], text: name, effect }));
  }
  return toHand(game, name, player);
}

describe("Time Distortion", () => {
  it("reverses the turn order as it's encountered, then is planeswalked away from (312.7)", () => {
    const { game } = table({ players: 4, planarDeck: ["Krosa", "Time Distortion", "Tazeem"] });
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(activePlayerOf(game.state)).toBe(A);
    expect(nextTurns(game, 4)).toEqual([D, C, B, A]);
  });

  it("reverses it back the next time it's encountered", () => {
    const { game } = table({ players: 3, planarDeck: ["Krosa", "Time Distortion"] });
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(nextTurns(game, 1)).toEqual([C]);
    roll(game, "planeswalker");
    expect(nextTurns(game, 3)).toEqual([A, B, C]);
  });
});

describe("Temple of Atropos", () => {
  const toEnd = (game: Game, player: PlayerId = A): string[] => stepsOf(game, () => toStep(game, "end", player));

  it("adds a beginning phase after your postcombat main phase, and after the next player's in their turn", () => {
    const { game } = table({ planarDeck: ["Temple of Atropos", "Krosa"] });
    const land = spawn(game, "Swamp", A, { tapped: true });
    const cards = hand(game, A).length;
    const steps = toEnd(game);
    expect(game.state.turn.number).toBe(1);
    expect(steps.slice(steps.indexOf("postcombat-main"))).toEqual(["postcombat-main", "untap", "upkeep", "draw", "end"]);
    expect(game.state.objects[land].tapped).toBe(false);
    expect(hand(game, A).length).toBe(cards + 1);

    nextTurn(game);
    const theirs = hand(game, B).length;
    const next = toEnd(game, B);
    expect(next.slice(next.indexOf("postcombat-main"))).toEqual(["postcombat-main", "untap", "upkeep", "draw", "end"]);
    expect(hand(game, B).length).toBe(theirs + 1);
  });

  it("does it for each postcombat main phase of the turn (505.1a)", () => {
    const { game } = table({ planarDeck: ["Temple of Atropos", "Krosa"] });
    lands(game, "Mountain", 4);
    toStep(game, "postcombat-main");
    settle(game);
    const steps = stepsOf(game, () => {
      // "After this main phase, there is an additional combat phase followed by an additional main phase."
      cast(game, toHand(game, "Relentless Assault"));
      toStep(game, "end");
    });
    expect(steps.filter((s) => s === "postcombat-main")).toHaveLength(1);
    expect(steps.slice(steps.indexOf("postcombat-main"))).toEqual([
      "postcombat-main",
      ...["untap", "upkeep", "draw"],
      ...["untap", "upkeep", "draw"],
      "end",
    ]);
  });

  it("reverses the turn order and planeswalks when chaos ensues", () => {
    const { game } = table({ players: 3, planarDeck: ["Temple of Atropos", "Krosa", "Tazeem"] });
    roll(game, "chaos");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(game.state.planechase?.deck).toEqual(["Tazeem", "Temple of Atropos"]);
    expect(nextTurns(game, 3)).toEqual([C, B, A]);
  });
});

describe("The Drum, Mining Facility", () => {
  it("pumps the roller's creatures and gives them haste on every roll, until end of turn", () => {
    const { game } = table({ planarDeck: ["The Drum, Mining Facility", "Krosa"] });
    lands(game, "Wastes", 1);
    const mine = spawn(game, "Grizzly Bears", A, { sick: true });
    const theirs = spawn(game, "Grizzly Bears", B);
    roll(game, "blank");
    expect(pt(game, mine)).toEqual({ power: 3, toughness: 3 });
    expect(keywords(game, mine).has("haste")).toBe(true);
    expect(pt(game, theirs)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, theirs).has("haste")).toBe(false);
    // One that arrives after isn't among them (rule 611.2c); a second roll counts it.
    const late = spawn(game, "Grizzly Bears", A);
    expect(pt(game, late)).toEqual({ power: 2, toughness: 2 });
    roll(game, "blank");
    expect(pt(game, mine)).toEqual({ power: 4, toughness: 4 });
    expect(pt(game, late)).toEqual({ power: 3, toughness: 3 });
    nextTurn(game);
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, mine).has("haste")).toBe(false);
    // "You" is whoever rolls it: bob, on his turn.
    roll(game, "blank");
    expect(pt(game, theirs)).toEqual({ power: 3, toughness: 3 });
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
  });

  it("ends the turn when chaos ensues, exiling what's on the stack with it (724.1)", () => {
    const { game, a } = table({ planarDeck: ["The Drum, Mining Facility", "Krosa"] });
    const mine = spawn(game, "Grizzly Bears");
    // The roll's own trigger under the chaos ability: exiled unresolved.
    a.orderTriggersFn = (_view, triggers) => {
      const chaosFirst = triggers.map((t, i) => ({ i, chaos: /end the turn/.test(t.text) }));
      return chaosFirst.sort((x, y) => Number(x.chaos) - Number(y.chaos)).map(({ i }) => i);
    };
    const steps = stepsOf(game, () => {
      roll(game, "chaos", { settle: false });
      game.advanceUntil((s) => s.turn.number === 2 && s.priority.holder === B);
    });
    expect(steps.slice(0, 2)).toEqual(["cleanup", "untap"]);
    expect(pt(game, mine)).toEqual({ power: 2, toughness: 2 });
    expect(activePlayerOf(game.state)).toBe(B);
    expect(faceUpNames(game)).toEqual(["The Drum, Mining Facility"]);
  });
});

describe("Pompeii", () => {
  const eruptions = (game: Game): number => counters(game, game.state.planechase!.faceUp[0].object, "eruption");

  it("gets an eruption counter as it's planeswalked to and at each planar controller's upkeep", () => {
    const { game } = table({ planarDeck: ["Krosa", "Pompeii"] });
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Pompeii"]);
    expect(eruptions(game)).toBe(1);
    nextTurn(game);
    expect(eruptions(game)).toBe(2);
    nextTurn(game);
    expect(eruptions(game)).toBe(3);
  });

  it("scries 2, then gets a counter, on a blank and on nothing else", () => {
    const { game, a } = table({ planarDeck: ["Pompeii", "Krosa"] });
    // The starting plane, it got one at the game's first upkeep.
    expect(eruptions(game)).toBe(1);
    const second = toLibrary(game, "Island");
    const first = toLibrary(game, "Forest");
    a.chooseScryFn = (_view, looked) => {
      expect(looked).toEqual([first, second]);
      return [first];
    };
    roll(game, "blank");
    expect(eruptions(game)).toBe(2);
    const library = game.state.zones.perPlayer[A].library;
    expect(library[0]).toBe(second);
    expect(library[library.length - 1]).toBe(first);
  });

  it("deals its counters' damage to each creature and player on chaos, takes a land from each, and planeswalks", () => {
    const { game, a, b } = table({ players: 3, planarDeck: ["Pompeii", "Krosa", "Tazeem"] });
    nextTurn(game);
    nextTurn(game);
    nextTurn(game);
    expect(activePlayerOf(game.state)).toBe(A);
    expect(eruptions(game)).toBe(4);
    const bear = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", C);
    const elves = spawn(game, "Llanowar Elves", A);
    const [, kept] = lands(game, "Forest", 2, A);
    const [theirs] = lands(game, "Forest", 1, B);
    pickPermanents(a, game.state.zones.shared.battlefield.find((id) => id !== kept && game.state.objects[id].cardName === "Forest")!);
    pickPermanents(b, theirs);
    roll(game, "chaos");
    for (const player of [A, B, C]) expect(life(game, player)).toBe(16);
    expect([bear, elves, giant].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "battlefield"]);
    // State-based actions wait for the whole ability (704.3): by then Krosa has made the 3/3 a 5/5.
    expect(game.state.objects[giant].damageMarked).toBe(4);
    expect(pt(game, giant)).toEqual({ power: 5, toughness: 5 });
    // A land each: alice's choice of two, bob's one, and carol has none.
    expect(graveyard(game, A).filter((id) => game.state.objects[id].cardName === "Forest")).toHaveLength(1);
    expect(zone(game, kept)).toBe("battlefield");
    expect(zone(game, theirs)).toBe("graveyard");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
  });

  it("counts its counters as they last were once it's gone (608.2h), and has none turned up again (901.7a)", () => {
    const { game } = table({ ownRegistry: true, planarDeck: ["Pompeii", "Krosa"] });
    nextTurn(game);
    nextTurn(game);
    expect(eruptions(game)).toBe(3);
    // Chaos twice: the first to resolve planeswalks away from it, to Krosa, and the second back to it.
    roll(game, "chaos", { settle: false });
    cast(game, testSpell(game, "Test Chaos", { kind: "chaos-ensues" }), { settle: false });
    settle(game);
    expect(life(game, A)).toBe(14);
    expect(life(game, B)).toBe(14);
    expect(faceUpNames(game)).toEqual(["Pompeii"]);
    expect(eruptions(game)).toBe(1);
    expect(quiet(game.state)).toBe(true);
  });
});
