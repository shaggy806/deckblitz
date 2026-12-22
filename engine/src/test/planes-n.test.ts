/**
 * Playtest planes and phenomena (Unknown Event) with abilities to activate, counters of their own
 * and rules for everyone's mana, each played for real: "when you planeswalk here" and "whenever
 * chaos ensues" from the planar die (rule 901.9), the rest through the turn, combat, mana
 * abilities and the stack. "You" is the planar controller, whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf } from "../state.js";

import {
  A,
  B,
  C,
  D,
  activate,
  counters,
  graveyard,
  hand,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickTargets,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toStep,
  tokensNamed,
  types,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

const faceUp = (game: Game): string[] =>
  game.state.planechase!.faceUp.map(({ object }) => game.state.objects[object].cardName);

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

/** Alice's turn 1 on Tazeem, `plane` next in the planar deck: `roll(game, "planeswalker")` goes
 * there. */
const nextTo = (plane: string, opts: { players?: 2 | 3 | 4; deck?: string } = {}): Table =>
  table({ planarDeck: ["Tazeem", plane, "Krosa"], ...opts });

/** Alice's turn 1 with `plane` already face up (the starting plane: 901.5): she didn't planeswalk
 * there, but its "at the beginning of your upkeep" has triggered once. */
const on = (plane: string, opts: { players?: 2 | 3 | 4; deck?: string } = {}): Table =>
  table({ planarDeck: [plane, "Tazeem"], ...opts });

/** The mana in `player`'s pool, a letter a unit ("CCR"). */
const pool = (game: Game, player: PlayerId = A): string =>
  game.state.players[player].manaPool
    .flatMap((unit) => Array<string>((unit as { count?: number }).count ?? 1).fill(unit.type))
    .sort()
    .join("");

/** `player`'s speed, `undefined` for none (rule 702.179b). */
const speed = (game: Game, player: PlayerId): number | undefined => game.state.players[player].speed;

/** The activated abilities of `source` that `player` is offered now. */
const offers = (game: Game, source: ObjectId, player: PlayerId = A) =>
  game.legalActions(player).flatMap((x) => (x.kind === "activate-ability" && x.source === source ? [x] : []));

/** `player` taps `source` for mana: the first mana ability of it they're offered. */
const tapForMana = (game: Game, source: ObjectId, player: PlayerId = A): void =>
  activate(game, source, offers(game, source, player)[0].abilityIndex, { player, settle: false });

describe("Omenpath Instability", () => {
  it("gives each player both tokens, then is planeswalked away from", () => {
    const { game } = nextTo("Omenpath Instability", { players: 3 });
    roll(game, "planeswalker");
    for (const player of [A, B, C]) {
      expect([tokensNamed(game, "Entropy Token", player), tokensNamed(game, "Omenpath Token", player)]).toEqual([1, 1]);
    }
    const [entropy] = named(game, "Entropy Token", A);
    expect([types(game, entropy), subtypes(game, entropy)]).toEqual([["enchantment"], ["Entropy"]]);
    expect(faceUp(game)).toEqual(["Krosa"]);
  });

  it("the tokens: chaos ensues, and planeswalk, each at sorcery speed for itself", () => {
    // Krosa's chaos: you may add {W}{U}{B}{R}{G}.
    const { game, a } = nextTo("Omenpath Instability");
    roll(game, "planeswalker");
    const [entropy] = named(game, "Entropy Token", A);
    const [omenpath] = named(game, "Omenpath Token", A);
    pickModes(a, 0);
    activate(game, entropy);
    expect(tokensNamed(game, "Entropy Token", A)).toBe(0);
    expect(game.state.eventLog.some((e) => e.type === "chaos-ensued")).toBe(true);
    expect(faceUp(game)).toEqual(["Krosa"]);
    activate(game, omenpath);
    expect(tokensNamed(game, "Omenpath Token", A)).toBe(0);
    expect(faceUp(game)).toEqual(["Tazeem"]);
    // Bob's wait for his own main phase.
    const theirs = [...named(game, "Entropy Token", B), ...named(game, "Omenpath Token", B)];
    game.dispatch({ type: "pass-priority", player: A });
    expect(game.state.priority.holder).toBe(B);
    for (const token of theirs) expect(offers(game, token, B)).toHaveLength(0);
    nextTurn(game);
    for (const token of theirs) expect(offers(game, token, B)).toHaveLength(1);
  });
});

describe("Ghirapur Grand Prix", () => {
  it("starts every player's engines who has none, as you planeswalk there", () => {
    const { game } = nextTo("Ghirapur Grand Prix", { players: 3 });
    game.debugApplyEffect(B, { kind: "increase-speed", amount: 3 });
    expect([A, B, C].map((p) => speed(game, p))).toEqual([undefined, 3, undefined]);
    roll(game, "planeswalker");
    expect([A, B, C].map((p) => speed(game, p))).toEqual([1, 3, 1]);
    // The inherent ability came with it (702.179d): an opponent losing life on your turn.
    game.debugApplyEffect(A, { kind: "lose-life", amount: 1, who: "each-opponent" });
    settle(game);
    expect(speed(game, A)).toBe(2);
  });

  it("puts X +1/+1 counters on a creature of yours at your end step, X your speed then", () => {
    const { game, a, b } = nextTo("Ghirapur Grand Prix");
    const mine = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Llanowar Elves");
    const theirs = spawn(game, "Grizzly Bears", B);
    roll(game, "planeswalker");
    game.debugApplyEffect(A, { kind: "lose-life", amount: 1, who: "each-opponent" });
    settle(game);
    const seen = watchTargets(a, () => [mine]);
    toStep(game, "end");
    settle(game);
    expect(seen.offered.map((ids) => [...ids].sort())).toEqual([[mine, other].sort()]);
    expect([mine, other, theirs].map((id) => counters(game, id))).toEqual([2, 0, 0]);
    // Bob is the planar controller on his turn: his creature, his speed.
    pickTargets(b, theirs);
    nextTurn(game);
    toStep(game, "end", B);
    settle(game);
    expect([counters(game, mine), counters(game, theirs)]).toEqual([2, 1]);
  });

  it("gives three Treasures to each player with the highest speed as you planeswalk away", () => {
    const { game } = nextTo("Ghirapur Grand Prix", { players: 4 });
    roll(game, "planeswalker");
    for (const player of [B, D]) game.debugApplyEffect(player, { kind: "increase-speed", amount: 2 });
    lands(game, "Wastes", 1);
    roll(game, "planeswalker");
    expect(faceUp(game)).toEqual(["Krosa"]);
    expect([A, B, C, D].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([0, 3, 0, 3]);
  });
});

describe("Jace's Zendikar", () => {
  it("adds one more mana of a type the permanent produced, whoever taps it and whatever it is", () => {
    const { game } = on("Jace's Zendikar");
    activate(game, spawn(game, "Mountain"), 0, { settle: false });
    expect(pool(game)).toBe("RR");
    activate(game, spawn(game, "Llanowar Elves"), 0, { settle: false });
    expect(pool(game)).toBe("GGRR");
    // Sol Ring's two and one more, not two more.
    activate(game, spawn(game, "Sol Ring"), 0, { settle: false });
    expect(pool(game)).toBe("CCCGGRR");
    const forest = spawn(game, "Forest", B);
    game.dispatch({ type: "pass-priority", player: A });
    activate(game, forest, 0, { player: B, settle: false });
    expect(pool(game, B)).toBe("GG");
  });

  it("burns a player for the mana they lose as a phase ends, and stops once it's turned face down", () => {
    const { game } = on("Jace's Zendikar");
    activate(game, spawn(game, "Mountain"), 0, { settle: false });
    toStep(game, "begin-combat");
    expect([life(game, A), life(game, B), pool(game)]).toEqual([18, 20, ""]);
    // Away: one mana from a land, and none of it burns.
    toStep(game, "postcombat-main");
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUp(game)).toEqual(["Tazeem"]);
    activate(game, spawn(game, "Mountain"), 0, { settle: false });
    expect(pool(game)).toBe("R");
    toStep(game, "end");
    expect(life(game, A)).toBe(18);
  });

  it("drains target player's mana on chaos: untapped, tapped, lost, burned, and yours", () => {
    const { game, a } = on("Jace's Zendikar");
    const forests = lands(game, "Forest", 2, B);
    for (const id of forests) game.state.objects[id].tapped = true;
    const elves = spawn(game, "Llanowar Elves", B, { tapped: true });
    pickTargets(a, B);
    roll(game, "chaos");
    // Two Forests for two each: four lost, four life, and four {G} for Alice.
    expect([life(game, B), pool(game, B), pool(game, A)]).toEqual([16, "", "GGGG"]);
    expect(forests.every((id) => game.state.objects[id].tapped)).toBe(true);
    // Only lands untap, and only theirs are tapped for mana.
    expect(game.state.objects[elves].tapped).toBe(true);
    // Unspent, it burns her in turn.
    toStep(game, "begin-combat");
    expect(life(game, A)).toBe(16);
  });
});

describe("Event Horizon", () => {
  it("makes nonbasic lands Wastes: no land types, no abilities but {T}: Add {C}, still nonbasic", () => {
    const { game } = on("Event Horizon");
    const tomb = spawn(game, "Overgrown Tomb");
    const mutavault = spawn(game, "Mutavault", B);
    const forest = spawn(game, "Forest");
    expect(subtypes(game, tomb)).toEqual([]);
    expect(types(game, tomb)).toEqual(["land"]);
    expect(subtypes(game, forest)).toEqual(["Forest"]);
    // One ability each: Mutavault's own two are gone.
    expect(offers(game, tomb)).toHaveLength(1);
    game.dispatch({ type: "pass-priority", player: A });
    expect(offers(game, mutavault, B)).toHaveLength(1);
    // Turned face down, they're what they were.
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(subtypes(game, tomb)).toEqual(["Swamp", "Forest"]);
  });

  it("adds an additional {C} as you tap a permanent for {C}, once however much, and only yours", () => {
    const { game } = on("Event Horizon");
    tapForMana(game, spawn(game, "Overgrown Tomb"));
    expect(pool(game)).toBe("CC");
    tapForMana(game, spawn(game, "Sol Ring"));
    expect(pool(game)).toBe("CCCCC");
    tapForMana(game, spawn(game, "Forest"));
    expect(pool(game)).toBe("CCCCCG");
    const theirs = spawn(game, "Mutavault", B);
    game.dispatch({ type: "pass-priority", player: A });
    tapForMana(game, theirs, B);
    expect(pool(game, B)).toBe("C");
  });

  it("on chaos: draws four, destroys target permanent, or may return a creature card", () => {
    const { game, a } = on("Event Horizon");
    const held = hand(game).length;
    pickModes(a, 0);
    roll(game, "chaos");
    expect(hand(game).length).toBe(held + 4);

    const rock = spawn(game, "Sol Ring", B);
    lands(game, "Wastes", 6);
    pickModes(a, 1);
    pickTargets(a, rock);
    roll(game, "chaos");
    expect(zone(game, rock)).toBe("graveyard");

    const bears = toGraveyard(game, "Grizzly Bears");
    const elves = toGraveyard(game, "Llanowar Elves");
    toGraveyard(game, "Grizzly Bears", B);
    toGraveyard(game, "Sol Ring");
    // The mode, then the "may".
    const answers = [[2], [0]];
    a.chooseModesFn = () => answers.shift() ?? [];
    const seen = watchTargets(a, () => [bears]);
    roll(game, "chaos");
    expect(seen.offered.map((ids) => [...ids].sort())).toEqual([[bears, elves].sort()]);
    expect([zone(game, bears), zone(game, elves)]).toEqual(["battlefield", "graveyard"]);
  });

  it("the return is a may: declined as it resolves, the card stays", () => {
    const { game, a } = on("Event Horizon");
    const bears = toGraveyard(game, "Grizzly Bears");
    // All three modes need something to choose.
    spawn(game, "Sol Ring", B);
    const answers = [[2], []];
    a.chooseModesFn = () => answers.shift() ?? [];
    pickTargets(a, bears);
    roll(game, "chaos");
    expect(graveyard(game)).toContain(bears);
  });
});
