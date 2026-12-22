/**
 * Playtest planes and phenomena (Unknown Event) that make tokens, count what was sacrificed or
 * destroyed, and return creatures, each played for real: "when you planeswalk here" and "whenever
 * chaos ensues" from the planar die (rule 901.9), the rest through the turn, combat and the
 * stack. "You" is the planar controller, whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import { effectiveColors } from "../characteristics.js";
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
  attack,
  cast,
  controller,
  counters,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickPermanents,
  pickTargets,
  pt,
  registryOf,
  settle,
  spawn,
  subtypes,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  tokensNamed,
  types,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

const faceUp = (game: Game): string => game.state.objects[game.state.planechase!.faceUp[0]!.object].cardName;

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
const nextTo = (plane: string, opts: { players?: 2 | 3 | 4 } = {}): Table =>
  table({ planarDeck: ["Tazeem", plane, "Krosa"], ...opts });

/** Alice's turn 1 with `plane` already face up (the starting plane: 901.5): she didn't planeswalk
 * there, but its "at the beginning of your upkeep" has triggered once. */
const on = (plane: string, opts: { players?: 2 | 3 | 4 } = {}): Table =>
  table({ planarDeck: [plane, "Tazeem"], ...opts });

const libraryNames = (game: Game, player: PlayerId): string[] =>
  game.state.zones.perPlayer[player].library.map((id) => game.state.objects[id].cardName);

const colors = (game: Game, id: ObjectId): string[] => [
  ...effectiveColors(game.state, registryOf(game), game.state.objects[id]),
];

/** `player` gains `amount` life, and what that sets off resolves. */
function gainLife(game: Game, amount: number, player: PlayerId = A): void {
  game.debugApplyEffect(player, { kind: "gain-life", amount });
  settle(game);
}

describe("Alesha's Arena", () => {
  it("may mill three as you planeswalk there and at the planar controller's upkeep", () => {
    const { game, a, b } = nextTo("Alesha's Arena");
    pickModes(a, 0);
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Alesha's Arena");
    expect(graveyard(game, A)).toHaveLength(3);
    // Bob's upkeep: he is the planar controller, and mills his own.
    pickModes(b, 0);
    nextTurn(game, "draw");
    expect(graveyard(game, B)).toHaveLength(3);
    expect(graveyard(game, A)).toHaveLength(3);
    // Alice's, declined.
    pickModes(a);
    nextTurn(game, "draw");
    expect(activePlayerOf(game.state)).toBe(A);
    expect(graveyard(game, A)).toHaveLength(3);
  });

  it("returns a creature card with power 2 or less attacking whichever player you choose", () => {
    const { game, a } = on("Alesha's Arena", { players: 3 });
    const attacker = spawn(game, "Grizzly Bears");
    const small = toGraveyard(game, "Grizzly Bears");
    const other = toGraveyard(game, "Llanowar Elves");
    toGraveyard(game, "Colossal Dreadmaw");
    toGraveyard(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [small]);
    a.chooseAttackTargetsFn = (_view, creatures) => creatures.map((c) => ({ object: c.object, target: C }));
    attack(game, a, [attacker], B);
    expect(seen.offered.map((ids) => [...ids].sort())).toEqual([[small, other].sort()]);
    expect([zone(game, small), zone(game, other)]).toEqual(["battlefield", "graveyard"]);
    expect(game.state.objects[small].tapped).toBe(true);
    expect([life(game, B), life(game, C)]).toEqual([18, 18]);
  });

  it("puts three +1/+1 counters on a creature of yours on chaos, with first strike this turn", () => {
    const { game, a } = on("Alesha's Arena");
    const bear = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Llanowar Elves");
    spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bear]);
    roll(game, "chaos");
    expect(seen.offered.map((ids) => [...ids].sort())).toEqual([[bear, other].sort()]);
    expect(counters(game, bear)).toBe(3);
    expect(keywords(game, bear).has("first-strike")).toBe(true);
    nextTurn(game);
    expect(counters(game, bear)).toBe(3);
    expect(keywords(game, bear).has("first-strike")).toBe(false);
  });
});

describe("Asmoranomardicadaistinaculdacar's Kitchen", () => {
  const KITCHEN = "Asmoranomardicadaistinaculdacar's Kitchen";

  it("makes a Food as you planeswalk there and for each creature entering under your control", () => {
    const { game } = nextTo(KITCHEN);
    roll(game, "planeswalker");
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(tokensNamed(game, "Food Token", A)).toBe(2);
    // Not a noncreature, nor another player's creature.
    enter(game, "Sol Ring");
    enter(game, "Grizzly Bears", B);
    expect(tokensNamed(game, "Food Token")).toBe(2);
    // On Bob's turn it's his.
    nextTurn(game);
    enter(game, "Grizzly Bears", B);
    enter(game, "Grizzly Bears", A);
    expect(tokensNamed(game, "Food Token", B)).toBe(1);
    expect(tokensNamed(game, "Food Token", A)).toBe(2);
  });

  it("makes the opponent you target lose as much life as you gained", () => {
    const { game, a } = on(KITCHEN, { players: 3 });
    const seen = watchTargets(a, () => [C]);
    gainLife(game, 5);
    expect(seen.offered).toEqual([[B, C]]);
    expect([life(game, A), life(game, B), life(game, C)]).toEqual([25, 20, 15]);
    gainLife(game, 5, B);
    expect([life(game, A), life(game, C)]).toEqual([25, 15]);
  });

  it("draws a card and loses 1 life for each artifact or creature sacrificed on chaos", () => {
    const { game, a } = on(KITCHEN);
    const bear = spawn(game, "Grizzly Bears");
    const ring = spawn(game, "Sol Ring");
    const kept = spawn(game, "Wind Drake");
    lands(game, "Wastes", 1);
    spawn(game, "Grizzly Bears", B);
    const held = hand(game, A).length;
    const seen = pickPermanents(a, bear, ring);
    roll(game, "chaos");
    expect([...seen.offered].sort()).toEqual([bear, kept, ring].sort());
    expect([zone(game, bear), zone(game, ring), zone(game, kept)]).toEqual(["graveyard", "graveyard", "battlefield"]);
    expect(hand(game, A)).toHaveLength(held + 2);
    expect(life(game, A)).toBe(18);
  });

  it("does nothing on chaos with nothing sacrificed", () => {
    const { game, a } = on(KITCHEN);
    const bear = spawn(game, "Grizzly Bears");
    const held = hand(game, A).length;
    pickPermanents(a);
    roll(game, "chaos");
    expect(zone(game, bear)).toBe("battlefield");
    expect(hand(game, A)).toHaveLength(held);
    expect(life(game, A)).toBe(20);
  });
});

describe("Black Lotus Lounge", () => {
  it("makes a Black Lotus as you planeswalk there and at the planar controller's upkeep", () => {
    const { game } = nextTo("Black Lotus Lounge");
    roll(game, "planeswalker");
    const [lotus] = named(game, "Black Lotus Token", A);
    expect(tokensNamed(game, "Black Lotus Token")).toBe(1);
    expect(types(game, lotus)).toEqual(["artifact"]);
    nextTurn(game);
    expect(tokensNamed(game, "Black Lotus Token", B)).toBe(1);
    nextTurn(game);
    expect(tokensNamed(game, "Black Lotus Token", A)).toBe(2);
  });

  it("has each player draw a card for each artifact token they control on chaos", () => {
    const { game } = on("Black Lotus Lounge", { players: 3 });
    // Alice's upkeep has made her one already.
    game.debugApplyEffect(A, { kind: "create-token", token: "Black Lotus Token", count: 1 });
    expect(tokensNamed(game, "Black Lotus Token", A)).toBe(2);
    game.debugApplyEffect(B, { kind: "create-token", token: "Food Token", count: 1 });
    // Not artifact tokens: an artifact card, a creature token.
    spawn(game, "Sol Ring");
    game.debugApplyEffect(C, { kind: "create-token", token: "3/3 White Angel Token", count: 1 });
    const held = [A, B, C].map((p) => hand(game, p).length);
    roll(game, "chaos");
    expect([A, B, C].map((p, i) => hand(game, p).length - held[i])).toEqual([2, 1, 0]);
  });
});

describe("Cat Café", () => {
  it("makes a Food as you planeswalk there and at your upkeep", () => {
    const { game } = nextTo("Cat Café");
    roll(game, "planeswalker");
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    nextTurn(game);
    expect(tokensNamed(game, "Food Token", B)).toBe(1);
    nextTurn(game);
    expect(tokensNamed(game, "Food Token", A)).toBe(2);
  });

  it("puts as many +1/+1 counters as you gained life on a creature of yours, with trample this turn", () => {
    const { game, a } = nextTo("Cat Café");
    roll(game, "planeswalker");
    lands(game, "Wastes", 2);
    const bear = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Llanowar Elves");
    const theirs = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bear]);
    activate(game, named(game, "Food Token", A)[0]);
    expect(seen.offered.map((ids) => [...ids].sort())).toEqual([[bear, other].sort()]);
    expect(counters(game, bear)).toBe(3);
    expect(keywords(game, bear).has("trample")).toBe(true);
    gainLife(game, 2, B);
    expect([counters(game, bear), counters(game, theirs)]).toEqual([3, 0]);
    nextTurn(game);
    expect(counters(game, bear)).toBe(3);
    expect(keywords(game, bear).has("trample")).toBe(false);
  });

  it("makes a Cat as big as the most counters on one permanent of yours on chaos", () => {
    const { game } = on("Cat Café");
    const put = (id: ObjectId, kinds: Record<string, number>): void => {
      game.state.objects[id].counters = kinds;
    };
    // Every kind counts, together, on one permanent — and not on another player's.
    const bear = spawn(game, "Grizzly Bears");
    put(bear, { "+1/+1": 2, flying: 1 });
    put(spawn(game, "Sol Ring"), { charge: 2 });
    put(spawn(game, "Grizzly Bears", B), { "+1/+1": 5 });
    roll(game, "chaos");
    const [cat] = named(game, "X/X Red Cat Token (Haste)", A);
    expect(pt(game, cat)).toEqual({ power: 3, toughness: 3 });
    expect(keywords(game, cat).has("haste")).toBe(true);
    expect(colors(game, cat)).toEqual(["R"]);
    expect(subtypes(game, cat)).toEqual(["Cat"]);
    // X was fixed as it was made.
    put(bear, { "+1/+1": 6 });
    expect(pt(game, cat)).toEqual({ power: 3, toughness: 3 });
  });

  it("makes a 0/0 Cat, which dies, with no counters among your permanents", () => {
    const { game } = on("Cat Café");
    spawn(game, "Grizzly Bears");
    const entered = game.eventsOfType("permanent-entered-battlefield").length;
    roll(game, "chaos");
    expect(game.eventsOfType("permanent-entered-battlefield")).toHaveLength(entered + 1);
    expect(tokensNamed(game, "X/X Red Cat Token (Haste)")).toBe(0);
  });
});

describe("Circus of the Sun", () => {
  const PERFORMER = "1/1 Red Performer Token (Flying, Haste)";

  it("makes two Performers as you planeswalk there and at your upkeep", () => {
    const { game } = nextTo("Circus of the Sun");
    roll(game, "planeswalker");
    expect(tokensNamed(game, PERFORMER, A)).toBe(2);
    const [one] = named(game, PERFORMER, A);
    expect(pt(game, one)).toEqual({ power: 1, toughness: 1 });
    expect(colors(game, one)).toEqual(["R"]);
    expect(subtypes(game, one)).toEqual(["Performer"]);
    expect([...keywords(game, one)].sort()).toEqual(["flying", "haste"]);
    nextTurn(game);
    expect(tokensNamed(game, PERFORMER, B)).toBe(2);
    nextTurn(game);
    expect(tokensNamed(game, PERFORMER, A)).toBe(4);
  });

  it("may return one of the flyers that dealt the damage, drawing cards equal to its power", () => {
    const { game, a } = nextTo("Circus of the Sun");
    roll(game, "planeswalker");
    const performers = named(game, PERFORMER, A);
    const drake = spawn(game, "Wind Drake");
    const bear = spawn(game, "Grizzly Bears");
    const home = spawn(game, "Wind Drake");
    const held = hand(game, A).length;
    const seen = pickPermanents(a, drake);
    attack(game, a, [...performers, drake, bear]);
    // The flyers that dealt damage: not the Bears, nor the Drake at home.
    expect([...seen.offered].sort()).toEqual([...performers, drake].sort());
    expect(seen.offered).not.toContain(home);
    expect(zone(game, drake)).toBe("hand");
    // The Drake, and two cards for its power.
    expect(hand(game, A)).toHaveLength(held + 3);
    expect(tokensNamed(game, PERFORMER, A)).toBe(2);
    expect(life(game, B)).toBe(20 - 1 - 1 - 2 - 2);
  });

  it("draws for a token returned, which ceases to exist", () => {
    const { game, a } = nextTo("Circus of the Sun");
    roll(game, "planeswalker");
    const performers = named(game, PERFORMER, A);
    const held = hand(game, A).length;
    pickPermanents(a, performers[0]);
    attack(game, a, performers);
    expect(tokensNamed(game, PERFORMER, A)).toBe(1);
    expect(hand(game, A)).toHaveLength(held + 1);
  });

  it("draws nothing if you return none", () => {
    const { game, a } = on("Circus of the Sun");
    const drake = spawn(game, "Wind Drake");
    const held = hand(game, A).length;
    pickPermanents(a);
    attack(game, a, [drake]);
    expect(life(game, B)).toBe(18);
    expect(zone(game, drake)).toBe("battlefield");
    expect(hand(game, A)).toHaveLength(held);
  });

  it("returns a creature you don't own to its owner's hand, and still draws", () => {
    const { game, a } = on("Circus of the Sun");
    const drake = spawn(game, "Wind Drake", B);
    game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [{ kind: "object", object: drake }]);
    game.debugApplyEffect(A, { kind: "grant-keyword", target: 0, keyword: "haste", duration: "end-of-turn" }, [
      { kind: "object", object: drake },
    ]);
    const held = hand(game, A).length;
    pickPermanents(a, drake);
    attack(game, a, [drake]);
    expect(hand(game, B)).toContain(drake);
    expect(hand(game, A)).toHaveLength(held + 2);
  });

  it("puts a flying counter on up to one creature on chaos, a Performer besides", () => {
    const { game, a } = on("Circus of the Sun");
    const bear = spawn(game, "Grizzly Bears", B);
    pickTargets(a, null);
    roll(game, "chaos");
    expect(subtypes(game, bear)).toEqual(["Bear"]);
    lands(game, "Wastes", 1);
    pickTargets(a, bear);
    roll(game, "chaos");
    expect(counters(game, bear, "flying")).toBe(1);
    expect(keywords(game, bear).has("flying")).toBe(true);
    expect([...subtypes(game, bear)].sort()).toEqual(["Bear", "Performer"]);
    nextTurn(game);
    expect([...subtypes(game, bear)].sort()).toEqual(["Bear", "Performer"]);
  });
});

/** The results of the six-sided dice rolled this game, two by two: each Elvish Impersonators'
 * base power and toughness. */
const elvishRolls = (game: Game) => {
  const results = game.eventsOfType("dice-rolled").flatMap((e) => (e.planar === undefined ? e.results : []));
  return Array.from({ length: results.length / 2 }, (_, i) => ({ power: results[2 * i], toughness: results[2 * i + 1] }));
};
const IMPERSONATORS = "Elvish Impersonators Token";

describe("Elvish Impersonation Contest", () => {
  it("makes an Elvish Impersonators as you planeswalk there and at your upkeep, each its own size", () => {
    const { game } = nextTo("Elvish Impersonation Contest");
    roll(game, "planeswalker");
    const [first] = named(game, IMPERSONATORS, A);
    expect(tokensNamed(game, IMPERSONATORS)).toBe(1);
    expect([colors(game, first), types(game, first), subtypes(game, first)]).toEqual([["G"], ["creature"], ["Elf"]]);
    expect(elvishRolls(game)).toHaveLength(1);
    expect(pt(game, first)).toEqual(elvishRolls(game)[0]);
    nextTurn(game);
    const [second] = named(game, IMPERSONATORS, B);
    expect(elvishRolls(game)).toHaveLength(2);
    expect(pt(game, second)).toEqual(elvishRolls(game)[1]);
    expect(pt(game, first)).toEqual(elvishRolls(game)[0]);
  });

  it("makes one a 6/6 for good on chaos, its controller getting a Treasure", () => {
    const { game, a } = on("Elvish Impersonation Contest");
    game.debugApplyEffect(B, { kind: "create-token", token: IMPERSONATORS, count: 1 });
    settle(game);
    // Alice's is from her upkeep.
    const [mine] = named(game, IMPERSONATORS, A);
    const [theirs] = named(game, IMPERSONATORS, B);
    spawn(game, "Llanowar Elves");
    const seen = watchTargets(a, () => [theirs]);
    const size = pt(game, mine);
    roll(game, "chaos");
    expect(seen.offered.map((ids) => [...ids].sort())).toEqual([[mine, theirs].sort()]);
    expect(pt(game, theirs)).toEqual({ power: 6, toughness: 6 });
    expect(pt(game, mine)).toEqual(size);
    expect([tokensNamed(game, "Treasure Token", A), tokensNamed(game, "Treasure Token", B)]).toEqual([0, 1]);
    nextTurn(game);
    expect(pt(game, theirs)).toEqual({ power: 6, toughness: 6 });
  });
});

describe("Elvish Impersonation Contest (Phenomenon)", () => {
  it("makes one for each player, each rolling for their own, and you the monarch", () => {
    // (Krosa, `nextTo`'s next plane, would give them +2/+2.)
    const planarDeck = ["Tazeem", "Elvish Impersonation Contest (Phenomenon)", "Academy at Tolaria West"];
    const { game } = table({ planarDeck, players: 3 });
    roll(game, "planeswalker");
    expect([A, B, C].map((p) => tokensNamed(game, IMPERSONATORS, p))).toEqual([1, 1, 1]);
    expect(game.eventsOfType("dice-rolled").flatMap((e) => (e.planar === undefined ? [e.player] : []))).toEqual([A, A, B, B, C, C]);
    expect([A, B, C].map((p) => pt(game, named(game, IMPERSONATORS, p)[0]))).toEqual(elvishRolls(game));
    expect(game.state.monarch).toBe(A);
    // Then planeswalked away from (312.7).
    expect(faceUp(game)).toBe("Academy at Tolaria West");
  });
});

describe("Jace's Capenna", () => {
  const ANGEL = "3/3 White Angel Token";

  it("makes an Angel as you planeswalk there and at your upkeep", () => {
    const { game } = nextTo("Jace's Capenna");
    roll(game, "planeswalker");
    expect(tokensNamed(game, ANGEL, A)).toBe(1);
    nextTurn(game);
    expect(tokensNamed(game, ANGEL, B)).toBe(1);
    nextTurn(game);
    expect(tokensNamed(game, ANGEL, A)).toBe(2);
  });

  it("lets a dead Angel's controller choose the noncreature permanent destroyed, a token's too", () => {
    const { game, a, b } = nextTo("Jace's Capenna", { players: 3 });
    roll(game, "planeswalker");
    const ring = spawn(game, "Sol Ring", C);
    const land = lands(game, "Wastes", 1, B)[0];
    const bear = spawn(game, "Grizzly Bears", B);
    const mine = watchTargets(a, () => [land]);
    let picked = ring;
    const theirs = watchTargets(b, () => [picked]);
    destroy(game, named(game, ANGEL, A)[0], C);
    expect(mine.offered).toEqual([[ring, land]]);
    expect(zone(game, land)).toBe("graveyard");
    expect(theirs.asked).toBe(0);
    // Bob's Angel, on Alice's turn: he chooses.
    destroy(game, spawn(game, "Serra Angel", B), C);
    expect(theirs.asked).toBe(1);
    expect(mine.asked).toBe(1);
    expect(zone(game, ring)).toBe("graveyard");
    // A token of his too, gone by the time its trigger is put on the stack
    // (rule 704.5d).
    game.debugApplyEffect(B, { kind: "create-token", token: ANGEL, count: 1 });
    settle(game);
    picked = spawn(game, "Sol Ring", C);
    destroy(game, named(game, ANGEL, B)[0], C);
    expect([mine.asked, theirs.asked]).toEqual([1, 2]);
    expect(zone(game, picked)).toBe("graveyard");
    // Not for a creature that isn't an Angel.
    destroy(game, bear, C);
    expect([mine.asked, theirs.asked]).toEqual([1, 2]);
  });

  it("destroys nothing if the Angel's controller chooses no target", () => {
    const { game, a } = on("Jace's Capenna");
    const ring = spawn(game, "Sol Ring", B);
    const seen = watchTargets(a);
    destroy(game, spawn(game, "Serra Angel"));
    expect(seen.offered).toEqual([[ring]]);
    expect(zone(game, ring)).toBe("battlefield");
  });

  it("makes an Angel for each roll of the planar die this turn on chaos", () => {
    const { game } = on("Jace's Capenna");
    lands(game, "Wastes", 3);
    // One from her upkeep.
    roll(game, "blank");
    roll(game, "blank");
    expect(tokensNamed(game, ANGEL)).toBe(1);
    roll(game, "chaos");
    expect(tokensNamed(game, ANGEL, A)).toBe(1 + 3);
    // Bob's turn: one from his upkeep, one for his own roll alone.
    nextTurn(game);
    roll(game, "chaos");
    expect(tokensNamed(game, ANGEL, B)).toBe(2);
  });
});

describe("Jalira's Show", () => {
  it("makes a 1/1 red flying Performer whenever you attack", () => {
    const { game, a } = on("Jalira's Show");
    attack(game, a, [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")]);
    const performers = named(game, "1/1 Red Performer Token (Flying)", A);
    expect(performers).toHaveLength(1);
    expect(pt(game, performers[0])).toEqual({ power: 1, toughness: 1 });
    expect(colors(game, performers[0])).toEqual(["R"]);
    expect(subtypes(game, performers[0])).toEqual(["Performer"]);
    expect([...keywords(game, performers[0])]).toEqual(["flying"]);
  });

  it("destroys a creature as you planeswalk there, and its controller reveals until a creature card", () => {
    const { game, a } = nextTo("Jalira's Show", { players: 3 });
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    const found = toLibrary(game, "Grizzly Bears", B);
    toLibrary(game, "Sol Ring", B);
    toLibrary(game, "Opt", B);
    const mine = libraryNames(game, A);
    pickTargets(a, dreadmaw);
    roll(game, "planeswalker");
    expect(zone(game, dreadmaw)).toBe("graveyard");
    expect(zone(game, found)).toBe("battlefield");
    expect(controller(game, found)).toBe(B);
    expect(libraryNames(game, B)[0]).toBe("Wastes");
    expect(libraryNames(game, B).slice(-2).sort()).toEqual(["Opt", "Sol Ring"]);
    expect(libraryNames(game, A)).toEqual(mine);
  });

  it("does the same on chaos, the reveal its own ability on the stack", () => {
    const { game, a } = on("Jalira's Show");
    const bear = spawn(game, "Grizzly Bears", B);
    const found = toLibrary(game, "Wind Drake", B);
    pickTargets(a, bear);
    roll(game, "chaos", { settle: false });
    game.advanceUntil((s) => s.objects[bear].zone === "graveyard");
    expect(zone(game, found)).toBe("library");
    game.advanceUntil((s) => s.zones.shared.stack.length === 1);
    expect(zone(game, found)).toBe("library");
    settle(game);
    expect(zone(game, found)).toBe("battlefield");
  });

  it("reveals nothing for no target, or for one that wasn't destroyed", () => {
    const { game, a } = on("Jalira's Show");
    const myr = spawn(game, "Darksteel Myr", B);
    const found = toLibrary(game, "Wind Drake", B);
    const top = toLibrary(game, "Wind Drake", A);
    pickTargets(a, null);
    roll(game, "chaos");
    lands(game, "Wastes", 1);
    pickTargets(a, myr);
    roll(game, "chaos");
    expect(zone(game, myr)).toBe("battlefield");
    expect([zone(game, found), zone(game, top)]).toEqual(["library", "library"]);
  });

  it("puts the whole library back when no creature card is in it", () => {
    const { game, a } = on("Jalira's Show");
    const bear = spawn(game, "Grizzly Bears", B);
    const before = libraryNames(game, B).length;
    pickTargets(a, bear);
    roll(game, "chaos");
    expect(zone(game, bear)).toBe("graveyard");
    expect(libraryNames(game, B)).toHaveLength(before);
  });
});

describe("Jalira's Showroom", () => {
  it("draws, then discards, whenever you cast a creature spell", () => {
    const { game, a } = on("Jalira's Showroom");
    lands(game, "Forest", 2);
    lands(game, "Wastes", 1);
    const bears = toHand(game, "Grizzly Bears");
    const chaff = toHand(game, "Opt");
    const held = hand(game, A).length;
    const library = libraryNames(game, A).length;
    a.chooseDiscardsFn = () => [chaff];
    cast(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, chaff)).toBe("graveyard");
    expect(libraryNames(game, A)).toHaveLength(library - 1);
    // The Bears cast, one drawn, one discarded.
    expect(hand(game, A)).toHaveLength(held - 1);
    // Not a noncreature spell.
    cast(game, toHand(game, "Sol Ring"));
    expect(libraryNames(game, A)).toHaveLength(library - 1);
  });

  it("destroys a creature on chaos, its controller putting the next creature card onto the battlefield", () => {
    const { game, a } = on("Jalira's Showroom");
    const dreadmaw = spawn(game, "Colossal Dreadmaw", B);
    const found = toLibrary(game, "Grizzly Bears", B);
    toLibrary(game, "Sol Ring", B);
    pickTargets(a, dreadmaw);
    roll(game, "chaos");
    expect(zone(game, dreadmaw)).toBe("graveyard");
    expect(zone(game, found)).toBe("battlefield");
    expect(controller(game, found)).toBe(B);
    expect(libraryNames(game, B).at(-1)).toBe("Sol Ring");
  });

  it("reveals even for a creature that wasn't destroyed, and not with no target", () => {
    const { game, a } = on("Jalira's Showroom");
    const myr = spawn(game, "Darksteel Myr", B);
    const found = toLibrary(game, "Wind Drake", B);
    const top = toLibrary(game, "Wind Drake", A);
    pickTargets(a, null);
    roll(game, "chaos");
    expect([zone(game, found), zone(game, top)]).toEqual(["library", "library"]);
    lands(game, "Wastes", 1);
    pickTargets(a, myr);
    roll(game, "chaos");
    expect(zone(game, myr)).toBe("battlefield");
    expect([zone(game, found), zone(game, top)]).toEqual(["battlefield", "library"]);
  });
});

describe("Phoenix Nest", () => {
  it("deals 4 damage to each creature without flying as you planeswalk there", () => {
    const { game } = nextTo("Phoenix Nest", { players: 3 });
    const ids = {
      mine: spawn(game, "Grizzly Bears"),
      theirs: spawn(game, "Grizzly Bears", B),
      big: spawn(game, "Colossal Dreadmaw", C),
      flyer: spawn(game, "Wind Drake", C),
    };
    roll(game, "planeswalker");
    expect([zone(game, ids.mine), zone(game, ids.theirs)]).toEqual(["graveyard", "graveyard"]);
    expect(game.state.objects[ids.big].damageMarked).toBe(4);
    expect(game.state.objects[ids.flyer].damageMarked).toBe(0);
    const dealt = game.eventsOfType("damage-dealt");
    expect(dealt).toHaveLength(3);
    expect(dealt.every((e) => game.state.objects[e.source].cardName === "Phoenix Nest")).toBe(true);
  });

  it("gives your flyers lifelink while it's face up", () => {
    const { game, a } = on("Phoenix Nest");
    const drake = spawn(game, "Wind Drake");
    const theirs = spawn(game, "Wind Drake", B);
    const bear = spawn(game, "Grizzly Bears");
    expect([drake, theirs, bear].map((id) => keywords(game, id).has("lifelink"))).toEqual([true, false, false]);
    attack(game, a, [drake, bear]);
    expect([life(game, A), life(game, B)]).toEqual([22, 16]);
    roll(game, "planeswalker");
    expect(faceUp(game)).toBe("Tazeem");
    expect(keywords(game, drake).has("lifelink")).toBe(false);
  });

  it("returns up to three creature cards with flying counters on chaos, and gives yours haste", () => {
    const { game, a } = on("Phoenix Nest");
    const [one, two, three] = [toGraveyard(game, "Grizzly Bears"), toGraveyard(game, "Colossal Dreadmaw"), toGraveyard(game, "Grizzly Bears")];
    const left = toGraveyard(game, "Wind Drake");
    const theirs = toGraveyard(game, "Grizzly Bears", B);
    toGraveyard(game, "Sol Ring");
    const sick = spawn(game, "Grizzly Bears", A, { sick: true });
    const bobs = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [one, two, three]);
    roll(game, "chaos");
    expect(seen.offered).toHaveLength(3);
    expect([...seen.offered[0]].sort()).toEqual([one, two, three, left].sort());
    for (const id of [one, two, three]) {
      expect(zone(game, id)).toBe("battlefield");
      expect(counters(game, id, "flying")).toBe(1);
      expect(["flying", "haste", "lifelink"].every((k) => keywords(game, id).has(k))).toBe(true);
    }
    expect([zone(game, left), zone(game, theirs)]).toEqual(["graveyard", "graveyard"]);
    expect([sick, bobs].map((id) => keywords(game, id).has("haste"))).toEqual([true, false]);
    // Until end of turn.
    nextTurn(game);
    expect(keywords(game, one).has("haste")).toBe(false);
    expect(keywords(game, one).has("flying")).toBe(true);
  });

  it("gives haste with no card returned", () => {
    const { game, a } = on("Phoenix Nest");
    const card = toGraveyard(game, "Grizzly Bears");
    const sick = spawn(game, "Grizzly Bears", A, { sick: true });
    pickTargets(a, null, null, null);
    roll(game, "chaos");
    expect(zone(game, card)).toBe("graveyard");
    expect(keywords(game, sick).has("haste")).toBe(true);
  });
});

describe("Pizza Parlor", () => {
  it("makes a Food for each nontoken creature of yours that enters", () => {
    const { game } = on("Pizza Parlor");
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Grizzly Bears"));
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    game.debugApplyEffect(A, { kind: "create-token", token: "3/3 White Angel Token", count: 1 });
    settle(game);
    enter(game, "Grizzly Bears", B);
    enter(game, "Sol Ring");
    expect(tokensNamed(game, "Food Token")).toBe(1);
    nextTurn(game);
    enter(game, "Grizzly Bears", B);
    expect(tokensNamed(game, "Food Token", B)).toBe(1);
  });

  it("gives your creatures +X/+X and haste on chaos for X artifacts sacrificed", () => {
    const { game, a } = on("Pizza Parlor");
    const [ring, relic, kept] = [spawn(game, "Sol Ring"), spawn(game, "Darksteel Relic"), spawn(game, "Sol Ring")];
    const bear = spawn(game, "Grizzly Bears", A, { sick: true });
    const theirs = spawn(game, "Grizzly Bears", B);
    const bobs = spawn(game, "Sol Ring", B);
    const seen = pickPermanents(a, ring, relic);
    roll(game, "chaos");
    expect([...seen.offered].sort()).toEqual([ring, relic, kept].sort());
    expect([ring, relic, kept, bobs].map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "battlefield", "battlefield"]);
    expect(pt(game, bear)).toEqual({ power: 4, toughness: 4 });
    expect(keywords(game, bear).has("haste")).toBe(true);
    expect(pt(game, theirs)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, theirs).has("haste")).toBe(false);
    // Only the creatures there as it resolved.
    expect(pt(game, spawn(game, "Grizzly Bears"))).toEqual({ power: 2, toughness: 2 });
    nextTurn(game);
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
  });

  it("gives haste alone with nothing sacrificed", () => {
    const { game, a } = on("Pizza Parlor");
    const ring = spawn(game, "Sol Ring");
    const bear = spawn(game, "Grizzly Bears", A, { sick: true });
    pickPermanents(a);
    roll(game, "chaos");
    expect(zone(game, ring)).toBe("battlefield");
    expect(pt(game, bear)).toEqual({ power: 2, toughness: 2 });
    expect(keywords(game, bear).has("haste")).toBe(true);
  });
});

describe("That's Enough Slices", () => {
  it("gives each player a Pizza, two to those with or tied for the least life", () => {
    const { game } = nextTo("That's Enough Slices", { players: 4 });
    for (const [player, amount] of [[B, 7], [C, 3], [D, 7]] as const) {
      game.debugApplyEffect(player, { kind: "lose-life", amount, who: "you" });
    }
    roll(game, "planeswalker");
    expect([A, B, C, D].map((p) => tokensNamed(game, "Pizza Token", p))).toEqual([1, 2, 1, 2]);
    // Then planeswalked away from (312.7).
    expect(faceUp(game)).toBe("Krosa");
  });

  it("gives everyone two when all are tied, and a Pizza is a Food that gains 6 life", () => {
    const { game } = nextTo("That's Enough Slices", { players: 3 });
    roll(game, "planeswalker");
    expect([A, B, C].map((p) => tokensNamed(game, "Pizza Token", p))).toEqual([2, 2, 2]);
    const [pizza] = named(game, "Pizza Token", A);
    expect(types(game, pizza)).toEqual(["artifact"]);
    expect(subtypes(game, pizza)).toEqual(["Food"]);
    lands(game, "Wastes", 2);
    activate(game, pizza);
    expect(life(game, A)).toBe(26);
    expect(tokensNamed(game, "Pizza Token", A)).toBe(1);
  });
});
