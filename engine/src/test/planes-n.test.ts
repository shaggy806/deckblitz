/**
 * Playtest planes and phenomena (Unknown Event) with abilities to activate, counters of their own
 * and rules for everyone's mana, each played for real: "when you planeswalk here" and "whenever
 * chaos ensues" from the planar die (rule 901.9), the rest through the turn, combat, mana
 * abilities and the stack. "You" is the planar controller, whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { ScriptedController } from "../controller.js";
import type { Game } from "../game.js";
import { createRng, type ObjectId, type PlayerId, type Rng } from "../primitives.js";
import { planarFace, type PlanarFace } from "../random-results.js";
import { activePlayerOf, type PlayerCounterKind } from "../state.js";

import {
  A,
  B,
  C,
  D,
  activate,
  attack,
  counters,
  destroy,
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
  ref,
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
    const mine = spawn(game, "Wastes", A, { tapped: true });
    pickTargets(a, B);
    roll(game, "chaos");
    // Two Forests for two each: four lost, four life, and four {G} for Alice.
    expect([life(game, B), pool(game, B), pool(game, A)]).toEqual([16, "", "GGGG"]);
    expect(forests.every((id) => game.state.objects[id].tapped)).toBe(true);
    // Only lands untap, and only theirs.
    expect([elves, mine].map((id) => game.state.objects[id].tapped)).toEqual([true, true]);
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

/** The first face-up plane's object. */
const planeOf = (game: Game): ObjectId => game.state.planechase!.faceUp[0].object;

/** Alice passes, so that Bob holds priority in her step. */
const passTo = (game: Game, player: PlayerId): void => {
  game.dispatch({ type: "pass-priority", player: A });
  expect(game.state.priority.holder).toBe(player);
};

describe("an activated ability of a face-up plane (rules 602.2, 901.6, 901.7)", () => {
  it("is its controller's to activate: the planar controller's, whoever turned it up", () => {
    const { game } = on("Waffle Hovel");
    const plane = planeOf(game);
    lands(game, "Forest", 5);
    lands(game, "Forest", 5, B);
    spawn(game, "Grizzly Bears");
    spawn(game, "Grizzly Bears", B);
    expect(offers(game, plane)).toHaveLength(1);
    passTo(game, B);
    expect(offers(game, plane, B)).toHaveLength(0);
    // Bob's turn: his, though Alice's game turned the plane up.
    nextTurn(game);
    expect(planeOf(game)).toBe(plane);
    expect(offers(game, plane, B)).toHaveLength(1);
    game.dispatch({ type: "pass-priority", player: B });
    expect(offers(game, plane, A)).toHaveLength(0);
  });

  it("uses the stack and is paid for as any other, and goes once the plane is turned face down", () => {
    const { game } = on("Waffle Hovel");
    const plane = planeOf(game);
    const forests = lands(game, "Forest", 5);
    const giant = spawn(game, "Hill Giant");
    const bears = spawn(game, "Grizzly Bears", B);
    activate(game, plane, 0, { targets: [ref(giant), ref(bears)], settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    expect(forests.every((id) => game.state.objects[id].tapped)).toBe(true);
    // The ability is no longer the plane's once it's on the stack (rule 113.7a).
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUp(game)).toEqual(["Tazeem"]);
    expect(zone(game, bears)).toBe("graveyard");
    // Neither the old object nor Tazeem has it to activate.
    lands(game, "Forest", 5);
    spawn(game, "Grizzly Bears", B);
    expect(offers(game, plane)).toHaveLength(0);
    expect(() => activate(game, plane, 0, { targets: [ref(giant), ref(named(game, "Grizzly Bears", B)[0])] })).toThrow(/not face up/);
  });

  it("isn't offered without the mana for it", () => {
    const { game } = on("Waffle Hovel");
    lands(game, "Forest", 4);
    spawn(game, "Grizzly Bears");
    spawn(game, "Grizzly Bears", B);
    expect(offers(game, planeOf(game))).toHaveLength(0);
    lands(game, "Forest", 1);
    expect(offers(game, planeOf(game))).toHaveLength(1);
  });

  it("is a bot's to use too", () => {
    const { game } = on("Waffle Hovel");
    lands(game, "Forest", 5);
    game.state.zones.perPlayer[A].hand = [];
    spawn(game, "Hill Giant", A, { sick: true });
    spawn(game, "Grizzly Bears", B);
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 40, timeBudgetMs: Infinity });
    expect(bot.act(game.controllerView(A))).toMatchObject({ type: "activate-ability", source: planeOf(game), abilityIndex: 0 });
  });
});

describe("Waffle Hovel", () => {
  it("makes a Food whenever you attack, once however many attack, for whoever's plane it is", () => {
    const { game, a, b } = on("Waffle Hovel");
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Hill Giant")];
    const theirs = spawn(game, "Grizzly Bears", B);
    attack(game, a, mine);
    settle(game);
    expect([tokensNamed(game, "Food Token", A), tokensNamed(game, "Food Token", B)]).toEqual([1, 0]);
    nextTurn(game);
    attack(game, b, [theirs], A);
    settle(game);
    expect([tokensNamed(game, "Food Token", A), tokensNamed(game, "Food Token", B)]).toEqual([1, 1]);
  });

  it("makes one for each creature you control that fights", () => {
    const { game, a } = on("Waffle Hovel");
    lands(game, "Forest", 5);
    const giant = spawn(game, "Hill Giant");
    const mine = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [giant, theirs]);
    activate(game, planeOf(game), 0, { targets: [ref(giant), ref(theirs)] });
    expect(seen.asked).toBe(0);
    expect([zone(game, giant), zone(game, theirs)]).toEqual(["battlefield", "graveyard"]);
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    // Two of yours fighting each other is two creatures you control fighting.
    game.debugApplyEffect(A, { kind: "fight", a: 0, b: 1 }, [ref(giant), ref(mine)]);
    settle(game);
    expect(tokensNamed(game, "Food Token", A)).toBe(3);
  });

  it("as you planeswalk away, each player with the most Food tokens draws two, tied or not", () => {
    const { game } = on("Waffle Hovel", { players: 4 });
    const food = (player: PlayerId, count: number): void =>
      game.debugApplyEffect(player, { kind: "create-token", token: "Food Token", count });
    food(A, 1);
    food(B, 2);
    food(C, 2);
    // A Food that's no token doesn't count.
    for (let i = 0; i < 3; i += 1) spawn(game, "Gingerbrute", D);
    const held = [A, B, C, D].map((p) => hand(game, p).length);
    roll(game, "planeswalker");
    expect(faceUp(game)).toEqual(["Tazeem"]);
    expect([A, B, C, D].map((p, i) => hand(game, p).length - held[i])).toEqual([0, 2, 2, 0]);
  });
});

describe("The Food Court", () => {
  it("makes everyone's artifacts Foods with the Food ability, until it's turned face down", () => {
    const { game } = on("The Food Court");
    const mine = spawn(game, "Ornithopter");
    const theirs = spawn(game, "Sol Ring", B);
    const forest = spawn(game, "Forest");
    lands(game, "Forest", 2, B);
    expect([mine, theirs, forest].map((id) => subtypes(game, id).includes("Food"))).toEqual([true, true, false]);
    passTo(game, B);
    // Sol Ring's own ability, and the Food's.
    const eat = offers(game, theirs, B).find((x) => x.abilityIndex === 1);
    expect(eat).toBeDefined();
    activate(game, theirs, 1, { player: B });
    expect([life(game, B), zone(game, theirs)]).toEqual([23, "graveyard"]);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(subtypes(game, mine)).toEqual(["Thopter"]);
  });

  it("three Foods you control for {W}{U}{B}{R}{G}: a mana ability, once each turn, only during your turn", () => {
    const { game, a } = on("The Food Court");
    const plane = planeOf(game);
    game.debugApplyEffect(A, { kind: "create-token", token: "Food Token", count: 2 });
    for (let i = 0; i < 4; i += 1) spawn(game, "Sol Ring", B);
    expect(offers(game, plane)).toHaveLength(0);
    const rocks = Array.from({ length: 4 }, () => spawn(game, "Ornithopter"));
    let asked = 0;
    a.chooseSacrificesFn = (_view, eligible, count) => {
      asked += 1;
      expect([eligible.length >= 3, count]).toEqual([true, 3]);
      return rocks.slice(0, 3);
    };
    expect(offers(game, plane)).toHaveLength(1);
    activate(game, plane, 0, { settle: false });
    game.advanceUntil((s) => s.awaiting === null);
    expect(asked).toBe(1);
    expect(game.state.zones.shared.stack).toHaveLength(0);
    expect(pool(game)).toBe("BGRUW");
    expect(rocks.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard", "graveyard", "battlefield"]);
    // Three Foods left, and none of the ability this turn.
    expect(offers(game, plane)).toHaveLength(0);
    // Bob's turn: his to activate, with his Sol Rings.
    nextTurn(game);
    expect(offers(game, plane, A)).toHaveLength(0);
    expect(offers(game, plane, B)).toHaveLength(1);
  });

  it("on chaos you become the monarch, or draw a card if you already are", () => {
    const { game } = on("The Food Court");
    const held = hand(game).length;
    game.debugApplyEffect(B, { kind: "become-monarch" });
    roll(game, "chaos");
    expect([game.state.monarch, hand(game).length - held]).toEqual([A, 0]);
    lands(game, "Wastes", 1);
    roll(game, "chaos");
    expect([game.state.monarch, hand(game).length - held]).toEqual([A, 1]);
  });
});

describe("Mysterious Planet", () => {
  /** The planet's charge counters. */
  const charge = (game: Game): number => counters(game, planeOf(game), "charge");

  it("is stationed by the planar controller's creatures, at sorcery speed, for their power", () => {
    const { game } = on("Mysterious Planet");
    const plane = planeOf(game);
    const giant = spawn(game, "Hill Giant", A, { sick: true });
    expect(offers(game, plane)).toHaveLength(1);
    activate(game, plane);
    expect([charge(game), game.state.objects[giant].tapped]).toEqual([3, true]);
    // Nothing untapped left to tap.
    expect(offers(game, plane)).toHaveLength(0);
    spawn(game, "Grizzly Bears");
    expect(offers(game, plane)).toHaveLength(1);
    toStep(game, "begin-combat");
    expect(offers(game, plane)).toHaveLength(0);
    // Bob stations the same planet on his turn.
    spawn(game, "Hill Giant", B);
    nextTurn(game);
    expect(offers(game, plane, B)).toHaveLength(1);
    activate(game, plane, 0, { player: B });
    expect(charge(game)).toBe(6);
  });

  it("with six counters, makes a Lander for each player you attack; with five, none", () => {
    const { game, a, b } = on("Mysterious Planet", { players: 3 });
    const planet = (n: number): void => game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "charge", amount: n }, [ref(planeOf(game))]);
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    planet(5);
    expect(charge(game)).toBe(5);
    attack(game, a, [mine[0]]);
    settle(game);
    expect(tokensNamed(game, "Lander Token", A)).toBe(0);
    planet(1);
    // Bob attacks as its controller, and it's his Lander.
    const theirs = spawn(game, "Grizzly Bears", B);
    nextTurn(game);
    attack(game, b, [theirs], A);
    settle(game);
    expect([tokensNamed(game, "Lander Token", A), tokensNamed(game, "Lander Token", B)]).toEqual([0, 1]);
    nextTurn(game);
    nextTurn(game);
    // Two of three attackers at Bob, one at Carol: two players attacked.
    a.declareAttackersFn = () => mine.map((attacker, i) => ({ attacker, defender: i === 2 ? C : B }));
    toStep(game, "postcombat-main");
    settle(game);
    expect(tokensNamed(game, "Lander Token", A)).toBe(2);
  });

  it("puts a +1/+1 counter on each creature you control on chaos and untaps them", () => {
    const { game } = on("Mysterious Planet");
    const mine = [spawn(game, "Grizzly Bears", A, { tapped: true }), spawn(game, "Hill Giant")];
    const ring = spawn(game, "Sol Ring", A, { tapped: true });
    const theirs = spawn(game, "Grizzly Bears", B, { tapped: true });
    roll(game, "chaos");
    expect([...mine, theirs].map((id) => counters(game, id))).toEqual([1, 1, 0]);
    expect([...mine, ring, theirs].map((id) => game.state.objects[id].tapped)).toEqual([false, false, true, true]);
  });

  it("turned face up again, it's a new planet with no counters (rule 901.7a)", () => {
    const { game } = on("Mysterious Planet");
    spawn(game, "Hill Giant");
    activate(game, planeOf(game));
    expect(charge(game)).toBe(3);
    for (const name of ["Tazeem", "Mysterious Planet"]) {
      game.debugApplyEffect(A, { kind: "planeswalk" });
      settle(game);
      expect(faceUp(game)).toEqual([name]);
    }
    expect(charge(game)).toBe(0);
  });
});

/** How many counters of `kind` each of `players` has (rule 122.1). */
const has = (game: Game, kind: PlayerCounterKind, ...players: readonly PlayerId[]): number[] =>
  players.map((p) => game.state.players[p].counters[kind] ?? 0);

/** Alice, the planar controller, planeswalks, or would. */
function planeswalk(game: Game): void {
  game.debugApplyEffect(A, { kind: "planeswalk" });
  settle(game);
}

const chaosEnsued = (game: Game): number => game.state.eventLog.filter((e) => e.type === "chaos-ensued").length;

describe("No Way Out (Plane)", () => {
  const NAME = "No Way Out (Plane)";
  const dread = (game: Game): number => counters(game, planeOf(game), "dread");

  it("enters with three dread counters, as the starting plane too", () => {
    expect(dread(on(NAME).game)).toBe(3);
    const { game } = nextTo(NAME);
    roll(game, "planeswalker");
    expect([faceUp(game), dread(game)]).toEqual([[NAME], 3]);
  });

  it("while it has dread counters any planeswalk is chaos instead, a counter a time; it comes back with three", () => {
    const { game } = on(NAME);
    // Off the die (rule 901.8), then by other effects.
    roll(game, "planeswalker");
    expect([faceUp(game), dread(game), chaosEnsued(game)]).toEqual([[NAME], 2, 1]);
    planeswalk(game);
    planeswalk(game);
    expect([faceUp(game), dread(game), chaosEnsued(game)]).toEqual([[NAME], 0, 3]);
    planeswalk(game);
    expect([faceUp(game), chaosEnsued(game)]).toEqual([["Tazeem"], 3]);
    planeswalk(game);
    expect([faceUp(game), dread(game), chaosEnsued(game)]).toEqual([[NAME], 3, 3]);
  });

  it("loses one to chaos off the die as well, and none it doesn't have", () => {
    const { game } = on(NAME);
    for (let left = 3; left > 0; left -= 1) {
      roll(game, "chaos");
      expect(dread(game)).toBe(left - 1);
      lands(game, "Wastes", 4);
    }
    roll(game, "chaos");
    expect([dread(game), faceUp(game)]).toEqual([0, [NAME]]);
  });

  it("manifests dread for whoever rolls the planar die, whatever it shows", () => {
    const { game } = on(NAME);
    roll(game, "blank");
    const down = (player: PlayerId): number =>
      game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].controller === player && game.state.objects[id].faceDown !== undefined).length;
    expect([down(A), graveyard(game, A).length, down(B)]).toEqual([1, 1, 0]);
    nextTurn(game);
    roll(game, "blank");
    expect([down(A), down(B), graveyard(game, B).length]).toEqual([1, 1, 1]);
  });

  it("on chaos each player may turn one face-down permanent of theirs face up", () => {
    const { game, a, b, c } = on(NAME, { players: 3 });
    const faceDown = (name: string, player: PlayerId): ObjectId => {
      const id = spawn(game, name, player);
      game.debugApplyEffect(player, { kind: "turn-face-down", target: 0 }, [ref(id)]);
      expect(game.state.objects[id].faceDown).toBeDefined();
      return id;
    };
    const mine = [faceDown("Hill Giant", A), faceDown("Grizzly Bears", A)];
    const theirs = faceDown("Hill Giant", B);
    const hers = faceDown("Hill Giant", C);
    spawn(game, "Llanowar Elves");
    const asked = [pickPermanents(a, mine[1]), pickPermanents(b), pickPermanents(c, hers)];
    game.debugApplyEffect(A, { kind: "chaos-ensues" });
    settle(game);
    expect(asked.map(({ offered }) => [...offered].sort())).toEqual([[...mine].sort(), [theirs], [hers]]);
    const down = [...mine, theirs, hers].map((id) => game.state.objects[id].faceDown !== undefined);
    expect(down).toEqual([true, false, true, false]);
  });

  it("turns them up together, once everyone has chosen: none seen before, and none kept down by another (rule 101.4)", () => {
    const { game, a, b } = on(NAME);
    const faceDown = (name: string, player: PlayerId): ObjectId => {
      const id = spawn(game, name, player);
      game.debugApplyEffect(player, { kind: "turn-face-down", target: 0 }, [ref(id)]);
      return id;
    };
    const isDown = (id: ObjectId): boolean => game.state.objects[id].faceDown !== undefined;
    // "Permanents your opponents control can't be turned face up during your turn."
    const watchdog = faceDown("Karlov Watchdog", A);
    const giant = faceDown("Hill Giant", B);
    pickPermanents(a, watchdog);
    const whenAsked: boolean[] = [];
    b.choosePermanentsFn = () => {
      whenAsked.push(isDown(watchdog));
      return [giant];
    };
    game.debugApplyEffect(A, { kind: "chaos-ensues" });
    settle(game);
    expect(whenAsked).toEqual([true]);
    expect([watchdog, giant].map(isDown)).toEqual([false, false]);
    // With it already up, bob's can't be.
    const ogre = faceDown("Gray Ogre", B);
    b.choosePermanentsFn = () => [ogre];
    game.debugApplyEffect(A, { kind: "chaos-ensues" });
    settle(game);
    expect(isDown(ogre)).toBe(true);
  });
});

describe("Fractured Realities", () => {
  /** Alice rolls her way from Tazeem to the phenomenon, `deck` under it. */
  const encounter = (deck: readonly string[], players: 2 | 3 = 2): Table => {
    const at = table({ planarDeck: ["Tazeem", "Fractured Realities", ...deck], players });
    roll(at.game, "planeswalker");
    return at;
  };

  it("planeswalks to the next two planes at once, the rest on the bottom", () => {
    const { game } = encounter(["Omenpath Instability", "Krosa", "Interplanar Tunnel", "Lethe Lake", "Naar Isle"]);
    expect(faceUp(game)).toEqual(["Krosa", "Lethe Lake"]);
    const { deck } = game.state.planechase!;
    expect(deck[0]).toBe("Naar Isle");
    expect([...deck].sort()).toEqual(["Fractured Realities", "Interplanar Tunnel", "Naar Isle", "Omenpath Instability", "Tazeem"]);
    // Neither phenomenon revealed on the way was encountered.
    expect(tokensNamed(game, "Entropy Token")).toBe(0);
  });

  it("makes their triggered abilities trigger twice, from planeswalking there on", () => {
    const { game } = encounter(["The Merch Booth", "Jace's Zendikar"]);
    expect(faceUp(game)).toEqual(["The Merch Booth", "Jace's Zendikar"]);
    expect(has(game, "❖", A)).toEqual([2]);
    lands(game, "Wastes", 1);
    roll(game, "blank");
    expect(has(game, "❖", A)).toEqual([4]);
    // A triggered mana ability as well: the Wastes that paid {1} for that roll
    // made {C} and two more, and a Mountain {R} and two more.
    expect(pool(game)).toBe("CC");
    activate(game, spawn(game, "Mountain"), 0, { settle: false });
    expect(pool(game)).toBe("CCRRR");
    // Its upkeep trigger, for the next planar controller too.
    nextTurn(game);
    expect(has(game, "❖", A, B)).toEqual([4, 2]);
  });

  it("makes chaos ensue twice on each of them", () => {
    // Krosa: you may add {W}{U}{B}{R}{G}. Lethe Lake: target player mills ten cards.
    const { game, a } = encounter(["Krosa", "Lethe Lake"]);
    pickModes(a, 0);
    pickTargets(a, B);
    lands(game, "Wastes", 1);
    roll(game, "chaos");
    expect([graveyard(game, B).length, pool(game)]).toEqual([20, "BBGGRRUUWW"]);
  });

  it("up to planeswalking away from them, and once turned up again they trigger once", () => {
    const { game, a } = encounter(["Waffle Hovel", "The Merch Booth"]);
    attack(game, a, [spawn(game, "Grizzly Bears")]);
    settle(game);
    expect(tokensNamed(game, "Food Token", A)).toBe(2);
    const held = hand(game).length;
    planeswalk(game);
    expect(faceUp(game)).toEqual(["Tazeem"]);
    // "When you planeswalk away from here", twice.
    expect(hand(game).length - held).toBe(4);
    const before = has(game, "❖", A)[0];
    while (faceUp(game)[0] !== "The Merch Booth") {
      if (game.state.planechase!.deck[0] === "Fractured Realities") game.state.planechase!.deck.push(game.state.planechase!.deck.shift()!);
      planeswalk(game);
    }
    expect(has(game, "❖", A)[0] - before).toBe(1);
  });

  it("with one plane left, goes to that one", () => {
    const { game } = encounter(["The Merch Booth"]);
    // Tazeem and the phenomenon itself went under it first.
    expect(faceUp(game)[0]).toBe("The Merch Booth");
    expect(has(game, "❖", A)).toEqual([2]);
  });
});

describe("a plane is no emblem (rules 114.1, 311)", () => {
  it("The Masamune's doubler leaves a plane's triggers alone", () => {
    const { game } = on("Agyrem");
    const host = spawn(game, "Grizzly Bears");
    const sword = spawn(game, "The Masamune");
    lands(game, "Wastes", 2);
    activate(game, sword, 0, { targets: [ref(host)] });
    expect(game.state.objects[sword].attachedTo).toBe(host);
    destroy(game, spawn(game, "Savannah Lions"));
    settle(game);
    const times = game.state.eventLog.map((e) => (e.type === "ability-triggered" && e.source === planeOf(game) ? (e.copies ?? 1) : 0));
    expect(times.reduce<number>((sum, n) => sum + n, 0)).toBe(1);
  });
});

describe("Raiders' Allegiance", () => {
  const pirates = (game: Game, player: PlayerId): number => tokensNamed(game, "Pirate Token", player);

  it("at your second main phase, a point counter and a Pirate for each player dealt combat damage", () => {
    const { game, a, b } = on("Raiders' Allegiance", { players: 3 });
    const mine = [spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears"), spawn(game, "Grizzly Bears")];
    const theirs = spawn(game, "Grizzly Bears", B);
    // Two at Bob, one at Carol: two players.
    a.declareAttackersFn = () => mine.map((attacker, i) => ({ attacker, defender: i === 2 ? C : B }));
    b.declareBlockersFn = () => [];
    toStep(game, "postcombat-main");
    settle(game);
    expect([has(game, "point", A, B, C), pirates(game, A)]).toEqual([[2, 0, 0], 2]);
    const [pirate] = named(game, "Pirate Token", A);
    expect([pt(game, pirate), keywords(game, pirate).has("menace")]).toEqual([{ power: 2, toughness: 2 }, true]);
    // Bob is the planar controller on his turn.
    nextTurn(game);
    a.declareBlockersFn = () => [];
    attack(game, b, [theirs], A);
    settle(game);
    expect([has(game, "point", A, B, C), pirates(game, B)]).toEqual([[2, 1, 0], 1]);
  });

  it("does nothing with no combat damage dealt to a player", () => {
    const { game } = on("Raiders' Allegiance");
    game.debugApplyEffect(A, { kind: "damage", amount: 3, who: "each-opponent" });
    toStep(game, "postcombat-main");
    settle(game);
    expect([has(game, "point", A, B), pirates(game, A)]).toEqual([[0, 0], 0]);
  });

  it("as you planeswalk away, pays everyone tied for the most point counters, then clears them", () => {
    const { game } = on("Raiders' Allegiance", { players: 4 });
    const points = (player: PlayerId, amount: number): void =>
      game.debugApplyEffect(player, { kind: "add-player-counters", counter: "point", amount });
    points(A, 1);
    points(B, 3);
    points(D, 3);
    const held = [A, B, C, D].map((p) => hand(game, p).length);
    planeswalk(game);
    expect([A, B, C, D].map((p) => tokensNamed(game, "Treasure Token", p))).toEqual([0, 3, 0, 3]);
    expect([A, B, C, D].map((p, i) => hand(game, p).length - held[i])).toEqual([0, 3, 0, 3]);
    expect(has(game, "point", A, B, C, D)).toEqual([0, 0, 0, 0]);
  });

  it("on chaos, proliferates once for each Pirate you control", () => {
    const { game, a } = on("Raiders' Allegiance");
    const bears = spawn(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 }, [ref(bears)]);
    game.debugApplyEffect(A, { kind: "add-player-counters", counter: "point", amount: 1 });
    game.debugApplyEffect(A, { kind: "create-token", token: "Pirate Token", count: 2 });
    game.debugApplyEffect(B, { kind: "create-token", token: "Pirate Token", count: 1 });
    let asked = 0;
    a.chooseProliferateFn = () => {
      asked += 1;
      return [ref(bears), ref(A)];
    };
    roll(game, "chaos");
    expect([asked, counters(game, bears), has(game, "point", A)]).toEqual([2, 3, [3]]);
  });
});

describe("The Merch Booth", () => {
  /** What Alice is offered of its three lines, by index. */
  const lines = (game: Game, player: PlayerId = A): number[] =>
    offers(game, planeOf(game), player).map((x) => x.abilityIndex).sort();
  const give = (game: Game, player: PlayerId, amount: number): void =>
    game.debugApplyEffect(player, { kind: "add-player-counters", counter: "❖", amount });

  it("gives you ❖ as you planeswalk there, at your upkeep, and as you roll", () => {
    const { game } = nextTo("The Merch Booth");
    roll(game, "planeswalker");
    // That roll was made on Tazeem.
    expect(has(game, "❖", A, B)).toEqual([1, 0]);
    lands(game, "Wastes", 1);
    roll(game, "blank");
    expect(has(game, "❖", A, B)).toEqual([2, 0]);
    nextTurn(game);
    expect(has(game, "❖", A, B)).toEqual([2, 1]);
  });

  it("sells a Food for one, a Toy named Fblthp for two and two cards for four", () => {
    const { game } = on("The Merch Booth");
    // The starting plane's upkeep trigger gave the first.
    expect([has(game, "❖", A), lines(game)]).toEqual([[1], [0]]);
    give(game, A, 6);
    expect(lines(game)).toEqual([0, 1, 2]);
    const held = hand(game).length;
    activate(game, planeOf(game), 2, { settle: false });
    // Paid as it's activated, and on the stack.
    expect([has(game, "❖", A), game.state.zones.shared.stack.length, hand(game).length - held]).toEqual([[3], 1, 0]);
    settle(game);
    expect(hand(game).length - held).toBe(2);
    expect(lines(game)).toEqual([0, 1]);
    activate(game, planeOf(game), 1);
    activate(game, planeOf(game), 0);
    expect([has(game, "❖", A), lines(game)]).toEqual([[0], []]);
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
    const [toy] = named(game, "Fblthp", A);
    expect([types(game, toy), subtypes(game, toy), pt(game, toy)]).toEqual([["artifact", "creature"], ["Toy"], { power: 1, toughness: 1 }]);
    expect(() => activate(game, planeOf(game), 0)).toThrow();
  });

  it("only during your turn, at any time in it; what you don't spend you keep", () => {
    const { game } = on("The Merch Booth");
    give(game, A, 3);
    give(game, B, 3);
    toStep(game, "end");
    expect(lines(game)).toEqual([0, 1, 2]);
    passTo(game, B);
    expect(lines(game, B)).toEqual([]);
    nextTurn(game);
    expect([lines(game, A), lines(game, B)]).toEqual([[], [0, 1, 2]]);
    expect(has(game, "❖", A, B)).toEqual([4, 4]);
    game.debugApplyEffect(B, { kind: "planeswalk" });
    settle(game);
    expect([faceUp(game), has(game, "❖", A, B)]).toEqual([["Tazeem"], [4, 4]]);
  });

  it("not on another player's turn, even as its planar controller", () => {
    // Bob leaves the game on his own turn: Carol is the planar controller for
    // the rest of it (rule 311.5), and it's still not her turn.
    const { game } = on("The Merch Booth", { players: 3 });
    give(game, C, 4);
    nextTurn(game);
    expect(lines(game, B)).toEqual([0]);
    game.concede(B);
    expect([activePlayerOf(game.state), game.state.planechase!.controller]).toEqual([B, C]);
    game.advanceUntil((s) => s.priority.holder === C);
    expect(activePlayerOf(game.state)).toBe(B);
    expect(lines(game, C)).toEqual([]);
    nextTurn(game);
    expect([activePlayerOf(game.state), lines(game, C)]).toEqual([C, [0, 1, 2]]);
  });
});

describe("Your Turn at the Merch Booth", () => {
  it("each player in turn spends their @ as they like, the rest kept", () => {
    const { game, a, b, c } = nextTo("Your Turn at the Merch Booth", { players: 3 });
    const order: string[] = [];
    /** Answers each question with the mode whose text begins `answers`' next, or stops. */
    const script = (seat: ScriptedController, name: string, ...answers: readonly string[]): void => {
      let next = 0;
      seat.chooseModesFn = (_view, _min, _max, modes) => {
        const wanted = answers[next];
        next += 1;
        order.push(`${name}: ${modes.map((text) => text.split(" ")[0]).join(" or ")} -> ${wanted ?? "stop"}`);
        const at = modes.findIndex((text) => text.startsWith(`${wanted} `));
        return wanted === undefined ? [] : [at];
      };
    };
    script(a, "a", "@@", "@");
    script(b, "b", "@", "@", "@");
    script(c, "c");
    const held = [A, B, C].map((p) => hand(game, p).length);
    roll(game, "planeswalker");
    expect(order).toEqual([
      "a: @@ or @ -> @@",
      "a: @ -> @",
      "b: @@ or @ -> @",
      "b: @@ or @ -> @",
      "b: @ -> @",
      "c: @@ or @ -> stop",
    ]);
    expect([A, B, C].map((p, i) => hand(game, p).length - held[i])).toEqual([1, 0, 0]);
    expect([A, B, C].map((p) => tokensNamed(game, "Fblthp", p))).toEqual([1, 3, 0]);
    expect(has(game, "@", A, B, C)).toEqual([0, 0, 3]);
    expect(faceUp(game)).toEqual(["Krosa"]);
  });

  it("is a bot's to answer: it spends what it has, and stops", () => {
    const { game, a } = nextTo("Your Turn at the Merch Booth");
    const bot = new EvalBotController(A, game.registry, { maxSimulations: 8 });
    a.chooseModes = bot.chooseModes.bind(bot);
    roll(game, "planeswalker");
    expect(faceUp(game)).toEqual(["Krosa"]);
    expect(has(game, "@", A)).toEqual([0]);
  });
});
