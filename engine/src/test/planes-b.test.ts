/**
 * Planes and phenomena that act on the planar deck itself or change the turn's structure
 * (rule 901, `docs/plans/planechase.md`), each played through the planar die and the turn.
 * "You" is the planar controller (901.6), alice on her turn.
 */
import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import { poolCounts } from "../mana.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  D,
  activate,
  cast,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  nextTurn,
  pickModes,
  pickPermanents,
  pt,
  quiet,
  ref,
  registryOf,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  zone,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

/** The planar deck, top card first. */
const planarDeck = (game: Game): readonly string[] => game.state.planechase!.deck;

/** Start the game's random stream again from `seed`. */
function reseed(game: Game, seed: number): void {
  const rng = createRng(seed);
  (game as unknown as { rng: Rng }).rng = rng;
  game.state.rngState = rng.seed;
}

/** The active player rolls the planar die (rule 901.9), the game's random stream set so it comes
 * up `face`; then everything settles, unless `settle: false`. */
function roll(game: Game, face: PlanarFace, opts: { settle?: boolean } = {}): void {
  let seed = 1;
  while (planarFace(1 + Math.floor(createRng(seed).next() * 6)) !== face) seed += 1;
  reseed(game, seed);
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

/** `seat` answers its questions about revealed cards by name, one list a question (none left: as
 * few as it may). Returns what each question offered. */
function pickPlanar(game: Game, seat: ScriptedController, ...answers: readonly (readonly string[])[]): string[][] {
  const offered: string[][] = [];
  const nameOf = (id: ObjectId): string => game.state.objects[id].cardName;
  seat.chooseFromZoneFn = (_view, eligible, min) => {
    const answer = answers[offered.length];
    offered.push(eligible.map(nameOf));
    return answer === undefined ? eligible.slice(0, min) : answer.map((name) => eligible.find((id) => nameOf(id) === name)!);
  };
  return offered;
}

/** Alice orders her own triggers (rule 603.3b): the one whose text matches `first` resolves first. */
function resolvesFirst(game: Game, seat: ScriptedController, first: RegExp): void {
  game.setOrdersOwnTriggers(A, true);
  seat.orderTriggersFn = (_view, triggers) => {
    const at = triggers.findIndex((t) => first.test(t.text));
    return [at, ...triggers.map((_, i) => i).filter((i) => i !== at)];
  };
}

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
    // The roll's own trigger is under the chaos ability.
    resolvesFirst(game, a, /end the turn/);
    const steps = stepsOf(game, () => {
      roll(game, "chaos", { settle: false });
      game.advanceUntil((s) => s.turn.number === 2 && s.priority.holder === B);
    });
    expect(steps.slice(0, 2)).toEqual(["cleanup", "untap"]);
    expect(game.state.eventLog.filter((e) => e.type === "ability-triggered")).toHaveLength(2);
    expect(game.state.eventLog.some((e) => e.type === "pt-modified")).toBe(false);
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

describe("Stairs to Infinity", () => {
  it("leaves no player a maximum hand size while it's face up", () => {
    const { game } = table({ planarDeck: ["Stairs to Infinity", "Krosa"] });
    for (const player of [A, B]) {
      game.state.players[player].maxHandSize = 7;
      while (hand(game, player).length < 10) toHand(game, "Island", player);
    }
    nextTurn(game);
    expect(hand(game, A)).toHaveLength(10);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    nextTurn(game);
    expect(hand(game, B)).toHaveLength(7);
  });

  it("draws a card for whoever rolls the planar die, whatever comes up", () => {
    const { game } = table({ planarDeck: ["Stairs to Infinity", "Krosa"] });
    lands(game, "Wastes", 1);
    const [mine, theirs] = [hand(game, A).length, hand(game, B).length];
    roll(game, "blank");
    expect(hand(game, A)).toHaveLength(mine + 1);
    roll(game, "chaos");
    expect(hand(game, A)).toHaveLength(mine + 2);
    expect(hand(game, B)).toHaveLength(theirs);
  });

  it("reveals the planar deck's top card on chaos, and puts it on the bottom only if you want", () => {
    const { game, a } = table({ players: 3, planarDeck: ["Stairs to Infinity", "Time Distortion", "Krosa", "Tazeem"] });
    lands(game, "Wastes", 1);
    const offered = pickPlanar(game, a, [], ["Time Distortion"]);
    const answer = a.chooseFromZoneFn;
    a.chooseFromZoneFn = (view, eligible, min, max) => {
      // Everyone sees it, and it's still in the planar deck (rule 701.20b).
      for (const player of [A, B, C]) expect(game.viewFor(player).objects[eligible[0]]?.cardName).toBe("Time Distortion");
      expect(planarDeck(game)).toEqual(["Time Distortion", "Krosa", "Tazeem"]);
      expect([min, max]).toEqual([0, 1]);
      return answer(view, eligible, min, max);
    };
    roll(game, "chaos");
    expect(planarDeck(game)).toEqual(["Time Distortion", "Krosa", "Tazeem"]);
    roll(game, "chaos");
    expect(planarDeck(game)).toEqual(["Krosa", "Tazeem", "Time Distortion"]);
    expect(offered).toEqual([["Time Distortion"], ["Time Distortion"]]);
    // Revealing a phenomenon isn't encountering it.
    expect(faceUpNames(game)).toEqual(["Stairs to Infinity"]);
    expect(nextTurns(game, 1)).toEqual([B]);
  });

  it("reveals nothing when the planar deck is empty", () => {
    const { game, a } = table({ planarDeck: ["Stairs to Infinity"] });
    const offered = pickPlanar(game, a);
    roll(game, "chaos");
    expect(offered).toEqual([]);
    expect(quiet(game.state)).toBe(true);
  });
});

describe("Pools of Becoming", () => {
  it("trades your hand for as many cards at your end step, put on the bottom in the order you pick", () => {
    const { game, a } = table({ planarDeck: ["Pools of Becoming", "Krosa"] });
    const mine = [...hand(game, A)];
    const theirs = [...hand(game, B)];
    expect(mine.length).toBeGreaterThan(2);
    const next = game.state.zones.perPlayer[A].library.slice(0, mine.length);
    a.chooseFromZoneFn = (_view, eligible, min) => {
      expect(min).toBe(mine.length);
      return [...eligible].reverse();
    };
    toStep(game, "end");
    settle(game);
    expect([...hand(game, A)].sort()).toEqual([...next].sort());
    expect(game.state.zones.perPlayer[A].library.slice(-mine.length)).toEqual([...mine].reverse());
    expect(hand(game, B)).toEqual(theirs);
    // "Your" end step is the planar controller's: bob's, on his turn.
    nextTurn(game);
    const held = [...hand(game, B)];
    toStep(game, "end", B);
    settle(game);
    expect(hand(game, B)).toHaveLength(held.length);
    expect(hand(game, B).some((id) => held.includes(id))).toBe(false);
  });

  it("draws nothing for an empty hand", () => {
    const { game } = table({ planarDeck: ["Pools of Becoming", "Krosa"] });
    game.debugApplyEffect(A, { kind: "discard-hand", who: "you" });
    settle(game);
    toStep(game, "end");
    settle(game);
    expect(hand(game, A)).toHaveLength(0);
  });

  it("triggers the chaos ability of each of the three cards it reveals, its own only once, and puts them on the bottom in any order", () => {
    const { game, a } = table({
      planarDeck: ["Pools of Becoming", "Panopticon", "Time Distortion", "Megaflora Jungle", "Krosa", "Tazeem"],
    });
    const cards = hand(game, A).length;
    const offered = pickPlanar(game, a, ["Megaflora Jungle", "Panopticon", "Time Distortion"]);
    roll(game, "chaos");
    expect(offered).toEqual([["Panopticon", "Time Distortion", "Megaflora Jungle"]]);
    // Panopticon's draws a card, and Megaflora Jungle's makes a Butterfly: neither was planeswalked to.
    expect(hand(game, A)).toHaveLength(cards + 1);
    expect(tokensNamed(game, "Butterfly Token", A)).toBe(1);
    expect(faceUpNames(game)).toEqual(["Pools of Becoming"]);
    expect(planarDeck(game)).toEqual(["Krosa", "Tazeem", "Megaflora Jungle", "Panopticon", "Time Distortion"]);
    expect(quiet(game.state)).toBe(true);
  });

  it("reveals what there is when the planar deck has fewer than three", () => {
    const { game, a } = table({ planarDeck: ["Pools of Becoming", "Panopticon"] });
    const cards = hand(game, A).length;
    const offered = pickPlanar(game, a);
    roll(game, "chaos");
    expect(hand(game, A)).toHaveLength(cards + 1);
    // One card has no order to choose.
    expect(offered).toEqual([]);
    expect(planarDeck(game)).toEqual(["Panopticon"]);
  });
});

describe("The Fertile Lands of Saulvinia", () => {
  const pool = (game: Game, player: PlayerId = A) => poolCounts(game.state.players[player].manaPool);

  it("adds one more mana of the type a land made, for whoever tapped it", () => {
    const { game } = table({ planarDeck: ["The Fertile Lands of Saulvinia", "Krosa"] });
    const [forest, second] = lands(game, "Forest", 2);
    const elves = spawn(game, "Llanowar Elves");
    const [island] = lands(game, "Island", 1, B);
    activate(game, forest);
    expect(pool(game)).toMatchObject({ G: 2 });
    // A creature is no land.
    activate(game, elves);
    expect(pool(game)).toMatchObject({ G: 3 });
    game.dispatch({ type: "pass-priority", player: A });
    activate(game, island, 0, { player: B, settle: false });
    expect(pool(game, B)).toMatchObject({ U: 2 });
    expect(pool(game)).toMatchObject({ G: 3 });
    expect(game.state.objects[second].tapped).toBe(false);
  });

  it("counts toward what a spell can be paid with, and stops once it's turned face down", () => {
    const { game } = table({ planarDeck: ["The Fertile Lands of Saulvinia", "Krosa"] });
    const [first, second] = lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect([first, second].filter((id) => game.state.objects[id].tapped)).toHaveLength(1);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    const third = lands(game, "Forest", 1)[0];
    activate(game, third);
    expect(pool(game)).toMatchObject({ G: 1 });
  });

  it("has chaos ensue on the next plane alone, which is only revealed, then puts it all on the bottom", () => {
    const { game, a } = table({
      planarDeck: ["The Fertile Lands of Saulvinia", "Time Distortion", "Megaflora Jungle", "Krosa", "Tazeem"],
    });
    const offered = pickPlanar(game, a, ["Megaflora Jungle", "Time Distortion"]);
    roll(game, "chaos");
    expect(tokensNamed(game, "Butterfly Token", A)).toBe(1);
    expect(offered).toEqual([["Time Distortion", "Megaflora Jungle"]]);
    expect(planarDeck(game)).toEqual(["Krosa", "Tazeem", "Megaflora Jungle", "Time Distortion"]);
    expect(faceUpNames(game)).toEqual(["The Fertile Lands of Saulvinia"]);
    expect(quiet(game.state)).toBe(true);
  });
});

describe("Interplanar Tunnel", () => {
  const DECK = [
    ...["Krosa", "Interplanar Tunnel", "Tazeem", "Time Distortion", "Naya", "Akoum", "Shiv", "Mutual Epiphany", "Gavony"],
    ...["Kessig", "Murasa"],
  ];
  const REVEALED = ["Tazeem", "Time Distortion", "Naya", "Akoum", "Shiv", "Mutual Epiphany", "Gavony"];

  it("puts the plane you pick from the next five on top, and so planeswalks to it", () => {
    const { game, a } = table({ planarDeck: DECK });
    const offered = pickPlanar(game, a, ["Shiv"]);
    roll(game, "planeswalker");
    expect(offered).toEqual([["Tazeem", "Naya", "Akoum", "Shiv", "Gavony"]]);
    expect(faceUpNames(game)).toEqual(["Shiv"]);
    const deck = planarDeck(game);
    expect(deck.slice(0, 3)).toEqual(["Kessig", "Murasa", "Krosa"]);
    expect([...deck.slice(3, 9)].sort()).toEqual(REVEALED.filter((name) => name !== "Shiv").sort());
    expect(deck.slice(9)).toEqual(["Interplanar Tunnel"]);
  });

  it("puts the rest on the bottom in a random order", () => {
    const orders = [1, 2, 3, 4].map((seed) => {
      const { game } = table({ planarDeck: DECK });
      roll(game, "planeswalker", { settle: false });
      reseed(game, seed);
      settle(game);
      return planarDeck(game).slice(3, 9).join();
    });
    expect(new Set(orders).size).toBeGreaterThan(1);
  });

  it("reveals the whole planar deck when it hasn't five planes, and doesn't ask about the only one", () => {
    const few = table({ planarDeck: ["Krosa", "Interplanar Tunnel", "Time Distortion", "Tazeem"] });
    const offered = pickPlanar(few.game, few.a, ["Krosa"]);
    roll(few.game, "planeswalker");
    expect(offered).toEqual([["Tazeem", "Krosa"]]);
    expect(faceUpNames(few.game)).toEqual(["Krosa"]);

    const one = table({ planarDeck: ["Krosa", "Interplanar Tunnel", "Time Distortion"] });
    const asked = pickPlanar(one.game, one.a);
    roll(one.game, "planeswalker");
    expect(asked).toEqual([]);
    expect(faceUpNames(one.game)).toEqual(["Krosa"]);
    expect(planarDeck(one.game)).toEqual(["Time Distortion", "Interplanar Tunnel"]);
  });
});

/** The last planeswalk: how many cards were left, and how many arrived at. */
const lastWalk = (game: Game): readonly [number, number] => {
  const event = game.state.eventLog.findLast((e) => e.type === "planeswalked");
  return event?.type === "planeswalked" ? [event.from.length, event.to.length] : [0, 0];
};

describe("Spatial Merging", () => {
  it("planeswalks to the next two planes at once: both arrivals trigger, and both planes' statics and chaos abilities work", () => {
    const { game, a } = table({
      planarDeck: ["Krosa", "Spatial Merging", "Time Distortion", "Panopticon", "Mutual Epiphany", "Megaflora Jungle", "Naya"],
    });
    lands(game, "Wastes", 3);
    const bear = spawn(game, "Grizzly Bears");
    const cards = hand(game, A).length;
    const offered = pickPlanar(game, a, ["Mutual Epiphany", "Time Distortion"]);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Panopticon", "Megaflora Jungle"]);
    expect(lastWalk(game)).toEqual([1, 2]);
    // "When you planeswalk to Panopticon, draw a card"; the phenomena on the way weren't encountered.
    expect(hand(game, A)).toHaveLength(cards + 1);
    expect(offered).toEqual([["Time Distortion", "Mutual Epiphany"]]);
    expect(planarDeck(game)).toEqual(["Naya", "Krosa", "Spatial Merging", "Mutual Epiphany", "Time Distortion"]);
    // Megaflora Jungle's +2/+2, and Krosa's no more.
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });

    roll(game, "chaos");
    expect(hand(game, A)).toHaveLength(cards + 2);
    expect(tokensNamed(game, "Butterfly Token", A)).toBe(1);

    // Planeswalking leaves both (rule 901.11c).
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Naya"]);
    expect(lastWalk(game)).toEqual([2, 1]);
    expect(planarDeck(game).slice(-2)).toEqual(["Panopticon", "Megaflora Jungle"]);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("goes on for the next planar controller, both planes theirs, and each triggers as it's left", () => {
    const { game } = table({ players: 3, planarDeck: ["Krosa", "Spatial Merging", "Sanctum of Serra", "Panopticon", "Naya"] });
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Sanctum of Serra", "Panopticon"]);
    // "At the beginning of your draw step, draw an additional card", on bob's turn.
    const theirs = hand(game, B).length;
    nextTurn(game);
    expect(hand(game, B)).toHaveLength(theirs + 2);
    const bear = spawn(game, "Grizzly Bears");
    const [land] = lands(game, "Forest", 1);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Naya"]);
    // "When you planeswalk away from Sanctum of Serra, destroy all nonland permanents."
    expect(zone(game, bear)).toBe("graveyard");
    expect(zone(game, land)).toBe("battlefield");
  });

  it("planeswalks to the one plane left when there's only one", () => {
    const { game } = table({ planarDeck: ["Krosa", "Spatial Merging", "Time Distortion"] });
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(planarDeck(game)).toEqual(["Spatial Merging", "Time Distortion"]);
  });
});

describe("Norn's Seedcore", () => {
  it("has chaos ensue as it's planeswalked to, and each chaos adds the next plane beside those face up", () => {
    const { game, a } = table({
      planarDeck: ["Krosa", "Norn's Seedcore", "Time Distortion", "Mutual Epiphany", "Megaflora Jungle", "Panopticon", "Naya"],
    });
    lands(game, "Wastes", 3);
    const cards = hand(game, A).length;
    const offered = pickPlanar(game, a, ["Mutual Epiphany", "Time Distortion"]);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Norn's Seedcore", "Megaflora Jungle"]);
    expect(lastWalk(game)).toEqual([0, 1]);
    expect(offered).toEqual([["Time Distortion", "Mutual Epiphany"]]);
    expect(planarDeck(game)).toEqual(["Panopticon", "Naya", "Krosa", "Mutual Epiphany", "Time Distortion"]);
    // Megaflora Jungle arrived after chaos had ensued.
    expect(tokensNamed(game, "Butterfly Token", A)).toBe(0);

    roll(game, "chaos");
    expect(faceUpNames(game)).toEqual(["Norn's Seedcore", "Megaflora Jungle", "Panopticon"]);
    expect(tokensNamed(game, "Butterfly Token", A)).toBe(1);
    expect(hand(game, A)).toHaveLength(cards + 1);

    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Naya"]);
    expect(lastWalk(game)).toEqual([3, 1]);
    expect(planarDeck(game)).toEqual([
      ...["Krosa", "Mutual Epiphany", "Time Distortion"],
      ...["Norn's Seedcore", "Megaflora Jungle", "Panopticon"],
    ]);
  });

  it("does planeswalk away from a phenomenon face up as its chaos ability resolves", () => {
    const { game, a } = table({ ownRegistry: true, planarDeck: ["Norn's Seedcore", "Mutual Epiphany", "Tazeem", "Naya"] });
    const cards = hand(game, A).length;
    // Its chaos ability and Mutual Epiphany's trigger together, its own to resolve first.
    resolvesFirst(game, a, /reveal cards from the top/);
    const both = { kind: "sequence", effects: [{ kind: "chaos-ensues" }, { kind: "planeswalk" }] } as const;
    cast(game, testSpell(game, "Test Chaos and Planeswalk", both));
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect(planarDeck(game)).toEqual(["Naya", "Norn's Seedcore", "Mutual Epiphany"]);
    // The encounter's ability still resolves.
    expect(hand(game, A)).toHaveLength(cards + 4);
  });
});

describe("Two Streams Facility", () => {
  const [GREEN, RED] = [0, 1];
  const chosen = (game: Game): Record<string, string> =>
    Object.fromEntries((game.viewFor(B).planechase?.faceUp[0].chosenBy ?? []).map(({ player, option }) => [player, option]));
  /** The rules' one land a turn (the harness's table allows 99). */
  const oneLand = (game: Game): void => {
    game.state.rules = { ...game.state.rules, maxLandsPerTurn: 1 };
  };
  const landDrops = (game: Game, player: PlayerId): number | null => game.viewFor(player).players[player].maxLandsThisTurn;

  it("asks each player, in turn order, at the first upkeep of the game, and at no upkeep after it", () => {
    const { game, a, b, c } = table({ players: 3, step: "upkeep", planarDeck: ["Two Streams Facility", "Krosa"] });
    const asked: PlayerId[] = [];
    for (const [seat, player, mode] of [[a, A, GREEN], [b, B, RED], [c, C, GREEN]] as const) {
      seat.chooseModesFn = () => {
        asked.push(player);
        return [mode];
      };
    }
    settle(game);
    expect(asked).toEqual([A, B, C]);
    expect(chosen(game)).toEqual({ alice: "green anchor", bob: "red waterfall", carol: "green anchor" });
    // A second upkeep the same turn, alice's extra turn before anyone else's, then the others'.
    spawn(game, "Sphinx of the Second Sun");
    lands(game, "Island", 5);
    toStep(game, "precombat-main");
    cast(game, toHand(game, "Time Warp"), { targets: [ref(A)] });
    const steps = stepsOf(game, () => expect(nextTurns(game, 4)).toEqual([A, B, C, A]));
    expect(steps.filter((step) => step === "upkeep").length).toBeGreaterThan(4);
    expect(asked).toEqual([A, B, C]);
  });

  it("gives green anchor's players a second land drop and red waterfall's creatures +2/+0 and haste, swapped by chaos", () => {
    const { game, a, b } = table({ players: 3, planarDeck: ["Krosa", "Two Streams Facility", "Tazeem"] });
    oneLand(game);
    lands(game, "Wastes", 1, B);
    const mine = spawn(game, "Grizzly Bears", A, { sick: true });
    const theirs = spawn(game, "Grizzly Bears", B);
    const third = spawn(game, "Grizzly Bears", C);
    pickModes(a, RED);
    pickModes(b, GREEN);
    // Carol's scripted seat takes the first, green anchor.
    roll(game, "planeswalker");
    expect(chosen(game)).toEqual({ alice: "red waterfall", bob: "green anchor", carol: "green anchor" });
    expect(pt(game, mine)).toEqual({ power: 4, toughness: 2 });
    expect(keywords(game, mine).has("haste")).toBe(true);
    for (const other of [theirs, third]) {
      expect(pt(game, other)).toEqual({ power: 2, toughness: 2 });
      expect(keywords(game, other).has("haste")).toBe(false);
    }
    // "You" is alice, whose plane it is, and she chose red waterfall: no second land for her.
    expect([A, B, C].map((player) => landDrops(game, player))).toEqual([1, 2, 2]);

    nextTurn(game);
    const play = (): void => {
      game.dispatch({ type: "play-land", player: B, card: toHand(game, "Forest", B) });
    };
    play();
    play();
    expect(play).toThrow(/already played/);

    roll(game, "chaos");
    expect(chosen(game)).toEqual({ alice: "green anchor", bob: "red waterfall", carol: "red waterfall" });
    expect([mine, theirs, third].map((id) => pt(game, id).power)).toEqual([2, 4, 4]);
    expect([A, B, C].map((player) => landDrops(game, player))).toEqual([2, 1, 1]);
    roll(game, "chaos");
    expect(chosen(game)).toEqual({ alice: "red waterfall", bob: "green anchor", carol: "green anchor" });
  });

  it("forgets what was chosen once it's turned face down, and asks again the next time (901.7a)", () => {
    const { game, a, b } = table({ planarDeck: ["Krosa", "Two Streams Facility"] });
    oneLand(game);
    lands(game, "Wastes", 3);
    const bear = spawn(game, "Grizzly Bears");
    pickModes(a, RED);
    pickModes(b, GREEN);
    roll(game, "planeswalker");
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 2 });
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, bear).has("haste")).toBe(false);
    expect(landDrops(game, B)).toBe(1);
    // Back again: nobody has chosen for this one until its ability resolves.
    pickModes(a, GREEN);
    roll(game, "planeswalker", { settle: false });
    game.advanceUntil((s) => s.planechase?.faceUp[0] !== undefined && faceUpNames(game)[0] === "Two Streams Facility");
    expect(chosen(game)).toEqual({});
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    settle(game);
    expect(chosen(game)).toEqual({ alice: "green anchor", bob: "green anchor" });
    expect(landDrops(game, A)).toBe(2);
  });

  it("does nothing on chaos while it's only revealed, nobody having chosen for it", () => {
    const { game } = table({ planarDeck: ["The Fertile Lands of Saulvinia", "Two Streams Facility", "Krosa"] });
    const bear = spawn(game, "Grizzly Bears");
    roll(game, "chaos");
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    expect(planarDeck(game)).toEqual(["Krosa", "Two Streams Facility"]);
    expect(quiet(game.state)).toBe(true);
  });
});

describe("a choice each player makes, noted on a permanent", () => {
  it("is read by its statics, swapped, and gone with it", () => {
    const { game, a, b } = table({ ownRegistry: true });
    game.state.rules = { ...game.state.rules, maxLandsPerTurn: 1 };
    const landDrops = (player: PlayerId): number | null => game.viewFor(player).players[player].maxLandsThisTurn;
    const text = "test streams";
    registryOf(game).register(
      defineCard({
        name: "Test Streams",
        manaCost: "{0}",
        colors: [],
        types: ["enchantment"],
        text,
        static: [
          { affects: { scope: "self" }, extraLandsPerTurn: 1, extraLandsForEachPlayer: { chose: "left" }, text },
          { affects: { scope: "filter", filter: { type: "creature", controllerChoseOnEnter: "right" } }, grantPt: [2, 0], text },
        ],
        triggered: [
          {
            trigger: { on: "enters-battlefield", who: "self" },
            targets: [],
            effect: {
              kind: "each-player-may",
              who: "each-player",
              choices: [
                { text: "Left", effect: { kind: "note", word: "left", by: "that-player" } },
                { text: "Right", effect: { kind: "note", word: "right", by: "that-player" } },
              ],
            },
            resolve: null,
            text,
          },
        ],
        activated: [{ cost: { tap: false, mana: "{0}" }, targets: [], effect: { kind: "note", swap: ["left", "right"] }, resolve: null, text }],
      }),
    );
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    pickModes(a, 0);
    pickModes(b, 1);
    const streams = enter(game, "Test Streams");
    expect([mine, theirs].map((id) => pt(game, id).power)).toEqual([2, 4]);
    expect([A, B].map(landDrops)).toEqual([2, 1]);
    activate(game, streams);
    expect([mine, theirs].map((id) => pt(game, id).power)).toEqual([4, 2]);
    expect([A, B].map(landDrops)).toEqual([1, 2]);
    destroy(game, streams);
    expect([mine, theirs].map((id) => pt(game, id).power)).toEqual([2, 2]);
    expect([A, B].map(landDrops)).toEqual([1, 1]);
  });
});
