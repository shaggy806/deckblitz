/**
 * Planes and phenomena that act on the planar deck itself or change the turn's structure
 * (rule 901, `docs/plans/planechase.md`), each played through the planar die and the turn.
 * "You" is the planar controller (901.6), alice on her turn.
 */
import { describe, expect, it } from "vitest";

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
  hand,
  keywords,
  lands,
  nextTurn,
  pt,
  settle,
  spawn,
  table,
  toHand,
  toStep,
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
