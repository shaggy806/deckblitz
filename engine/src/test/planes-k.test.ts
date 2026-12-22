/**
 * The playtest planes about counters, types and a side each player takes (`docs/plans/planechase.md`),
 * and what the engine grew for them: players named by the side they took (`side-taken.ts`), land types
 * counted, amass with a token of its own. A planeswalk and chaos come from rolling the planar die
 * (rules 901.8, 311.7), an upkeep from playing on to it, on bob's turn as on alice's, since "you" is
 * whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import { computeCharacteristics } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";
import { activePlayerOf, printedCardName } from "../state.js";
import { hasSubtype, isCreatureType, subtypeFitsTypes } from "../subtypes.js";
import {
  A,
  B,
  C,
  attack,
  blockOffer,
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
  ref,
  registryOf,
  settle,
  spawn,
  subtypes,
  table,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  types,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

const lastPlanarFace = (game: Game): PlanarFace | undefined => {
  for (let i = game.state.eventLog.length - 1; i >= 0; i -= 1) {
    const e = game.state.eventLog[i];
    if (e.type === "dice-rolled" && e.planar !== undefined) return e.planar;
  }
  return undefined;
};

/** Alice rolls the planar die (901.9), what came of it still on the stack. */
function rollOnly(game: Game, face: PlanarFace): void {
  settle(game);
  game.dispatch({ type: "roll-planar-die", player: A });
  expect(lastPlanarFace(game)).toBe(face);
}

/** Alice rolls the planar die, and what came of it is played out. */
function roll(game: Game, face: PlanarFace): void {
  rollOnly(game, face);
  settle(game);
}

const seeds = new Map<string, number>();
/** A Planechase table at alice's turn 1 main phase whose planar die comes up `faces`, one a roll:
 * the seed is searched for (the die is the game's own random stream), the last one that did it
 * tried first. A second roll costs {1} (901.9): the test brings the lands. */
function tableRolling(
  faces: readonly PlanarFace[],
  planarDeck: readonly string[],
  opts: Parameters<typeof table>[0] = {},
): Table {
  const key = faces.join();
  const known = seeds.get(key);
  for (const seed of [...(known === undefined ? [] : [known]), ...Array.from({ length: 600 }, (_, i) => i + 1)]) {
    const probe = table({ ...opts, seed, planarDeck }).game;
    lands(probe, "Wastes", 9);
    const came = faces.every((face) => {
      settle(probe);
      probe.dispatch({ type: "roll-planar-die", player: A });
      return lastPlanarFace(probe) === face;
    });
    if (came) {
      seeds.set(key, seed);
      return table({ ...opts, seed, planarDeck });
    }
  }
  throw new Error(`no seed up to 600 rolls ${key}`);
}

/** On Krosa, alice's first roll about to planeswalk to `name`. */
const beforeWalkingTo = (name: string, opts?: Parameters<typeof table>[0]): Table =>
  tableRolling(["planeswalker"], ["Krosa", name, "Tazeem"], opts);
/** On `name` since the game began, alice's first roll about to be chaos. */
const beforeChaosOn = (name: string, opts?: Parameters<typeof table>[0]): Table =>
  tableRolling(["chaos"], [name, "Krosa"], opts);
/** On `name` since the game began, on turn 1. */
const on = (name: string, opts: Parameters<typeof table>[0] = {}): Table => {
  const t = table({ ...opts, planarDeck: [name, "Krosa"] });
  settle(t.game);
  return t;
};
/** Away from the plane face up, as an effect of whoever's turn it is does it, and what that triggers
 * played out. */
const walkAway = (game: Game): void => {
  game.debugApplyEffect(activePlayerOf(game.state), { kind: "planeswalk" });
  settle(game);
};
/** `player`'s next upkeep, its triggers resolved. */
const upkeepOf = (game: Game, player: PlayerId): void => {
  do nextTurn(game, "upkeep");
  while (game.state.priority.holder !== player);
  settle(game);
};

/** Every token on the battlefield, as the name it goes by (a copy's, what it copies) and its controller. */
const tokens = (game: Game): ObjectId[] => game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].isToken);
const nameAndController = (game: Game, id: ObjectId): [string, PlayerId] => [
  printedCardName(game.state.objects[id]),
  controller(game, id),
];

const is = (game: Game, id: ObjectId, subtype: string): boolean => hasSubtype(subtypes(game, id), subtype);
const colors = (game: Game, id: ObjectId): string[] =>
  [...computeCharacteristics(game.state, registryOf(game), id).colors].sort();
/** The side each player is on, as everyone sees it on the plane. */
const sides = (game: Game, viewer: PlayerId = B): Record<string, string> =>
  Object.fromEntries((game.viewFor(viewer).planechase?.faceUp[0].chosenBy ?? []).map(({ player, option }) => [player, option]));
const setCounters = (game: Game, id: ObjectId, kind: string, n: number): void =>
  game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: kind, amount: n }, [ref(id)]);

describe("Bagel Valley", () => {
  it("gives a creature every creature type and a land every land type, for as long as the counter's there", () => {
    const { game, a } = beforeWalkingTo("Bagel Valley");
    const bears = spawn(game, "Grizzly Bears");
    const [wastes] = lands(game, "Wastes", 1);
    const ring = spawn(game, "Sol Ring");
    const theirs = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bears]);
    roll(game, "planeswalker");
    // "Target creature or land you control".
    expect(seen.offered[0]).toEqual(expect.arrayContaining([bears, wastes]));
    expect(seen.offered[0]).not.toContain(ring);
    expect(seen.offered[0]).not.toContain(theirs);
    expect(counters(game, bears, "everything")).toBe(1);
    expect([is(game, bears, "Goblin"), is(game, bears, "Bear"), is(game, bears, "Forest")]).toEqual([true, true, false]);

    // Alice's own next upkeep; bob's in between was his to use, and he picked his Bears.
    pickTargets(a, wastes);
    upkeepOf(game, A);
    expect(counters(game, theirs, "everything")).toBe(1);
    expect([is(game, wastes, "Desert"), is(game, wastes, "Forest"), is(game, wastes, "Goblin")]).toEqual([true, true, false]);

    // Left behind, the plane has nothing more to say, but the counters stay, and with them the types.
    walkAway(game);
    expect(faceUpNames(game)).toEqual(["Tazeem"]);
    expect([is(game, bears, "Goblin"), is(game, wastes, "Desert")]).toEqual([true, true]);
    game.debugApplyEffect(A, { kind: "remove-counter-all", filter: {}, counter: "everything", amount: "all" });
    expect([is(game, bears, "Goblin"), is(game, bears, "Bear"), is(game, wastes, "Desert")]).toEqual([false, true, false]);
  });

  it("makes a land creature every land type, not every creature type", () => {
    const { game, a } = beforeWalkingTo("Bagel Valley");
    const arbor = spawn(game, "Dryad Arbor");
    pickTargets(a, arbor);
    roll(game, "planeswalker");
    expect([is(game, arbor, "Desert"), is(game, arbor, "Dryad"), is(game, arbor, "Goblin")]).toEqual([true, true, false]);
  });

  it("discovers as many as there are everything counters among all permanents when you attack", () => {
    const { game, a } = on("Bagel Valley");
    const bears = spawn(game, "Grizzly Bears");
    setCounters(game, bears, "everything", 1);
    setCounters(game, spawn(game, "Sol Ring", B), "everything", 2);
    // X is 3: past a Hill Giant of mana value 4, to a Gray Ogre of 3, which declined goes to hand.
    const ogre = toLibrary(game, "Gray Ogre");
    const giant = toLibrary(game, "Hill Giant");
    attack(game, a, [bears]);
    expect(zone(game, ogre)).toBe("hand");
    expect(zone(game, giant)).toBe("library");
  });

  it("copies each permanent you control with a counter on chaos, not the others' and not the counters", () => {
    const { game } = beforeChaosOn("Bagel Valley");
    const bears = spawn(game, "Grizzly Bears");
    const ring = spawn(game, "Sol Ring");
    spawn(game, "Gray Ogre");
    for (const id of [bears, ring, spawn(game, "Hill Giant", B)]) setCounters(game, id, "everything", 2);
    roll(game, "chaos");
    const copies = tokens(game);
    expect(copies.map((id) => nameAndController(game, id)).sort()).toEqual([
      ["Grizzly Bears", A],
      ["Sol Ring", A],
    ]);
    expect(copies.map((id) => counters(game, id, "everything"))).toEqual([0, 0]);
  });
});

describe("Grachtengordel", () => {
  const BOAT = "Rondvaartboot Vehicle Token";
  const crew = (game: Game, source: ObjectId, pilot: ObjectId): void => {
    game.dispatch({ type: "activate-ability", player: A, source, abilityIndex: 0, targets: [], tap: [pilot] });
    settle(game);
  };

  it("gives each player a 3/2 Rondvaartboot Vehicle with crew 1", () => {
    const { game } = beforeWalkingTo("Grachtengordel", { players: 3 });
    const pilot = spawn(game, "Elite Vanguard");
    roll(game, "planeswalker");
    expect([A, B, C].map((player) => tokensNamed(game, BOAT, player))).toEqual([1, 1, 1]);
    const [boat] = named(game, BOAT, A);
    expect([types(game, boat), subtypes(game, boat), colors(game, boat)]).toEqual([["artifact"], ["Rondvaartboot", "Vehicle"], []]);
    crew(game, boat, pilot);
    expect([types(game, boat).includes("creature"), pt(game, boat)]).toEqual([true, { power: 3, toughness: 2 }]);
    expect(subtypes(game, boat)).toEqual(["Rondvaartboot", "Vehicle"]);
  });

  it("gives every Vehicle islandwalk and a card for its controller when it connects", () => {
    const { game, a, b } = on("Grachtengordel");
    const pilot = spawn(game, "Elite Vanguard");
    const copter = spawn(game, "Smuggler's Copter");
    const theirs = spawn(game, "Smuggler's Copter", B);
    const bears = spawn(game, "Grizzly Bears");
    expect([copter, theirs, bears].map((id) => keywords(game, id).has("islandwalk"))).toEqual([true, true, false]);
    pickModes(a);
    pickModes(b);
    crew(game, copter, pilot);
    const held = [hand(game).length, hand(game, B).length];
    attack(game, a, [copter, bears]);
    expect(life(game, B)).toBe(20 - 3 - 2);
    // One for the Copter; the Bears are no Vehicle, and the Copter's own loot was declined.
    expect([hand(game).length, hand(game, B).length]).toEqual([held[0] + 1, held[1]]);
  });

  it.each([["Island", false], ["Forest", true]])("has a Vehicle blockable by a player with only a %s: %s (702.14c)", (land, blockable) => {
    const { game, a } = on("Grachtengordel");
    const pilot = spawn(game, "Elite Vanguard");
    const copter = spawn(game, "Smuggler's Copter");
    const bears = spawn(game, "Grizzly Bears");
    spawn(game, land, B);
    const drake = spawn(game, "Wind Drake", B);
    crew(game, copter, pilot);
    const offer = blockOffer(game, a, [copter, bears]);
    const canBlock = offer.eligible.find((e) => e.blocker === drake)?.canBlock ?? [];
    expect([canBlock.includes(copter), canBlock.includes(bears)]).toEqual([blockable, true]);
  });

  it("floods a land, which is an Island for good, and draws for every flood counter there is", () => {
    const { game, a } = tableRolling(["chaos", "chaos"], ["Grachtengordel", "Krosa"]);
    lands(game, "Wastes", 1);
    const forest = spawn(game, "Forest", B);
    setCounters(game, spawn(game, "Sol Ring", B), "flood", 1);
    pickTargets(a, forest);
    const held = hand(game).length;
    roll(game, "chaos");
    expect([is(game, forest, "Island"), is(game, forest, "Forest"), counters(game, forest, "flood")]).toEqual([true, true, 1]);
    expect(hand(game)).toHaveLength(held + 2);
    roll(game, "chaos");
    expect(hand(game)).toHaveLength(held + 2 + 3);
    game.debugApplyEffect(A, { kind: "remove-counter-all", filter: {}, counter: "flood", amount: "all" });
    nextTurn(game);
    expect(is(game, forest, "Island")).toBe(true);
  });

  it("draws nothing if the land is gone (608.2b)", () => {
    const { game, a } = beforeChaosOn("Grachtengordel");
    const forest = spawn(game, "Forest", B);
    setCounters(game, spawn(game, "Sol Ring"), "flood", 3);
    pickTargets(a, forest);
    const held = hand(game).length;
    rollOnly(game, "chaos");
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.awaiting === null);
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(forest)]);
    settle(game);
    expect(zone(game, forest)).toBe("graveyard");
    expect(hand(game)).toHaveLength(held);
  });
});

describe("Shy Town", () => {
  it("makes up to one creature of each opponent's a Coward, with a counter", () => {
    const { game, a } = beforeWalkingTo("Shy Town", { players: 3 });
    const bobs = spawn(game, "Grizzly Bears", B);
    const carols = spawn(game, "Hill Giant", C);
    const mine = spawn(game, "Grizzly Bears");
    const seen = watchTargets(a, () => [bobs, carols]);
    roll(game, "planeswalker");
    expect(seen.offered).toEqual([[bobs], [carols]]);
    expect([bobs, carols, mine].map((id) => [counters(game, id, "shy"), is(game, id, "Coward")])).toEqual([
      [1, true],
      [1, true],
      [0, false],
    ]);
    // In addition to its other types, and it lasts: the counter and the plane gone, still a Coward.
    expect(is(game, bobs, "Bear")).toBe(true);
    game.debugApplyEffect(A, { kind: "remove-counter-all", filter: {}, counter: "shy", amount: "all" });
    walkAway(game);
    nextTurn(game);
    expect(is(game, bobs, "Coward")).toBe(true);
  });

  it("does it on chaos too, and leaves out an opponent whose creature you don't pick", () => {
    const { game, a } = beforeChaosOn("Shy Town", { players: 3 });
    const bobs = spawn(game, "Grizzly Bears", B);
    const carols = spawn(game, "Hill Giant", C);
    pickTargets(a, null, carols);
    roll(game, "chaos");
    expect([is(game, bobs, "Coward"), is(game, carols, "Coward")]).toEqual([false, true]);
  });

  it("makes a hasty Warrior each upkeep, which no Coward can block", () => {
    const { game, b } = on("Shy Town");
    // The game began here, so alice had her upkeep's; now bob, whose turn it is, has his.
    const warriors = () => [A, B].map((player) => tokensNamed(game, "Warrior Token (Shy Town)", player));
    expect(warriors()).toEqual([1, 0]);
    upkeepOf(game, B);
    expect(warriors()).toEqual([1, 1]);
    const [warrior] = named(game, "Warrior Token (Shy Town)", B);
    expect([pt(game, warrior), colors(game, warrior), subtypes(game, warrior), keywords(game, warrior).has("haste")]).toEqual([
      { power: 2, toughness: 2 },
      ["R"],
      ["Warrior"],
      true,
    ]);
    const coward = spawn(game, "Grizzly Bears", A);
    game.debugApplyEffect(A, { kind: "become", target: 0, addSubtypes: ["Coward"], duration: "permanent" }, [ref(coward)]);
    const brave = spawn(game, "Grizzly Bears", A);
    const ogre = spawn(game, "Gray Ogre", B);
    // Any Warrior, not the token alone: a changeling is one (702.73a).
    const changeling = spawn(game, "Woodland Changeling", B);
    const offer = blockOffer(game, b, [warrior, ogre, changeling], A);
    const canBlock = (id: ObjectId) => [...(offer.eligible.find((e) => e.blocker === id)?.canBlock ?? [])].sort();
    expect(canBlock(coward)).toEqual([ogre]);
    expect(canBlock(brave)).toEqual([warrior, ogre, changeling].sort());
  });
});

describe("Sky Deck", () => {
  it("puts a glass counter on up to one nonland permanent as you arrive, each upkeep and on chaos", () => {
    const { game, a, b } = tableRolling(["planeswalker", "chaos"], ["Krosa", "Sky Deck"]);
    const [wastes] = lands(game, "Wastes", 1);
    const ring = spawn(game, "Sol Ring", B);
    const bears = spawn(game, "Grizzly Bears");
    const seen = watchTargets(a, () => [ring]);
    roll(game, "planeswalker");
    expect(seen.offered[0]).toEqual(expect.arrayContaining([ring, bears]));
    expect(seen.offered[0]).not.toContain(wastes);
    expect(counters(game, ring, "glass")).toBe(1);
    pickTargets(a, null);
    roll(game, "chaos");
    expect([ring, bears].map((id) => counters(game, id, "glass"))).toEqual([1, 0]);
    pickTargets(b, bears);
    upkeepOf(game, B);
    expect([ring, bears].map((id) => counters(game, id, "glass"))).toEqual([1, 1]);
  });

  it("destroys every permanent with one as you planeswalk away, whoever's and whatever it is", () => {
    const { game } = on("Sky Deck");
    const ring = spawn(game, "Sol Ring", B);
    const bears = spawn(game, "Grizzly Bears");
    const spared = spawn(game, "Grizzly Bears");
    const [wastes] = lands(game, "Wastes", 1);
    const myr = spawn(game, "Darksteel Myr");
    for (const id of [ring, bears, wastes, myr]) setCounters(game, id, "glass", 1);
    settle(game);
    expect(zone(game, ring)).toBe("battlefield");
    walkAway(game);
    expect([ring, bears, wastes, spared, myr].map((id) => zone(game, id))).toEqual([
      "graveyard",
      "graveyard",
      "graveyard",
      "battlefield",
      "battlefield",
    ]);
  });
});

describe("The Windy City", () => {
  it("puts a flying counter on a nontoken creature of yours without flying, as you arrive and each upkeep", () => {
    const { game, a, b } = beforeWalkingTo("The Windy City");
    const bears = spawn(game, "Grizzly Bears");
    const ogre = spawn(game, "Gray Ogre");
    const drake = spawn(game, "Wind Drake");
    const theirs = spawn(game, "Hill Giant", B);
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 1 });
    const seen = watchTargets(a, () => [bears]);
    roll(game, "planeswalker");
    expect([...seen.offered[0]].sort()).toEqual([bears, ogre].sort());
    expect([counters(game, bears, "flying"), keywords(game, bears).has("flying")]).toEqual([1, true]);
    expect(keywords(game, drake).has("flying")).toBe(true);
    pickTargets(b, theirs);
    upkeepOf(game, B);
    expect(keywords(game, theirs).has("flying")).toBe(true);
  });

  it("exiles a flyer on chaos, which its owner alone may cast for {2} while it's there — and nobody airbent", () => {
    const { game, a } = beforeChaosOn("The Windy City");
    const angel = spawn(game, "Serra Angel", B);
    const bears = spawn(game, "Grizzly Bears", B);
    spawn(game, "Avatar Aang");
    const seen = watchTargets(a, () => [angel]);
    const held = hand(game).length;
    roll(game, "chaos");
    expect(seen.offered[0]).toContain(angel);
    expect(seen.offered[0]).not.toContain(bears);
    expect(zone(game, angel)).toBe("exile");
    // Avatar Aang's "whenever you … airbend, draw a card" saw nothing (701.65b), as it does see airbending.
    expect(hand(game)).toHaveLength(held);
    game.debugApplyEffect(A, { kind: "exile", target: 0, airbend: true }, [ref(bears)]);
    settle(game);
    expect(hand(game)).toHaveLength(held + 1);
    const offers = (player: PlayerId) => game.legalActions(player).filter((o) => o.kind === "cast-spell" && o.card === angel);
    lands(game, "Wastes", 2);
    expect(offers(A)).toEqual([]);
    // "For as long as it remains exiled", which is longer than anyone stays here.
    walkAway(game);
    nextTurn(game);
    expect(offers(B)).toEqual([]);
    lands(game, "Wastes", 2, B);
    expect(offers(B)).toHaveLength(1);
    cast(game, angel, { player: B, via: "airbend" });
    expect([zone(game, angel), controller(game, angel)]).toEqual(["battlefield", B]);
    expect(game.state.zones.shared.battlefield.filter((id) => controller(game, id) === B && game.state.objects[id].tapped)).toHaveLength(2);
  });

  it("takes every flying counter off every creature as you planeswalk away", () => {
    const { game } = on("The Windy City");
    const bears = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Hill Giant", B);
    const ring = spawn(game, "Sol Ring");
    for (const id of [bears, theirs, theirs, ring]) setCounters(game, id, "flying", 1);
    setCounters(game, bears, "+1/+1", 1);
    walkAway(game);
    expect([bears, theirs, ring].map((id) => counters(game, id, "flying"))).toEqual([0, 0, 1]);
    expect(counters(game, bears)).toBe(1);
    expect(keywords(game, theirs).has("flying")).toBe(false);
  });
});

describe("Ureni's Lair", () => {
  it("makes one of the creatures entering in your turn a flying 5/5 Spirit Dragon as well, once a turn, for good", () => {
    const { game, a } = on("Ureni's Lair");
    lands(game, "Plains", 2);
    a.choosePermanentsFn = (_view, eligible) => eligible.slice(0, 1);
    cast(game, toHand(game, "Raise the Alarm"));
    // Two Soldiers entered together: one of them, not both.
    const soldiers = named(game, "Soldier Token");
    const dragons = soldiers.filter((id) => is(game, id, "Dragon"));
    expect(tokensNamed(game, "Soldier Token")).toBe(2);
    expect(dragons).toHaveLength(1);
    const [dragon] = dragons;
    expect(game.state.objects[dragon].stackCount ?? 1).toBe(1);
    expect([pt(game, dragon), counters(game, dragon, "flying"), keywords(game, dragon).has("flying")]).toEqual([
      { power: 5, toughness: 5 },
      1,
      true,
    ]);
    expect([is(game, dragon, "Spirit"), is(game, dragon, "Soldier"), colors(game, dragon)]).toEqual([true, true, ["W"]]);
    // Only once each turn.
    const bears = enter(game, "Grizzly Bears");
    expect(is(game, bears, "Dragon")).toBe(false);
    walkAway(game);
    nextTurn(game);
    expect(pt(game, dragon)).toEqual({ power: 5 + 2, toughness: 5 + 2 }); // Krosa's +2/+2
  });

  it("asks which, among all that entered together", () => {
    const { game, a } = on("Ureni's Lair");
    const before = spawn(game, "Gray Ogre");
    lands(game, "Forest", 5);
    const offered: (readonly ObjectId[])[] = [];
    a.choosePermanentsFn = (_view, eligible) => {
      offered.push(eligible);
      return eligible.filter((id) => is(game, id, "Wolf"));
    };
    cast(game, toHand(game, "Bestial Menace"));
    expect(offered).toHaveLength(1);
    expect(offered[0]).toHaveLength(3);
    expect(offered[0]).not.toContain(before);
    const dragons = offered[0].filter((id) => is(game, id, "Dragon"));
    expect(dragons.map((id) => [is(game, id, "Wolf"), pt(game, id), colors(game, id)])).toEqual([
      [true, { power: 5, toughness: 5 }, ["G"]],
    ]);
  });

  it("isn't for a creature entering in another player's turn, nor for theirs in yours", () => {
    const { game, b } = on("Ureni's Lair");
    expect(is(game, enter(game, "Grizzly Bears", B), "Dragon")).toBe(false);
    b.choosePermanentsFn = (_view, eligible) => eligible.slice(0, 1);
    nextTurn(game);
    expect(is(game, enter(game, "Grizzly Bears", A), "Dragon")).toBe(false);
    expect(is(game, enter(game, "Grizzly Bears", B), "Dragon")).toBe(true);
  });

  it("gives your Dragons menace and haste until end of turn on chaos", () => {
    const { game } = beforeChaosOn("Ureni's Lair");
    const mine = spawn(game, "Shivan Dragon");
    const theirs = spawn(game, "Shivan Dragon", B);
    const bears = spawn(game, "Grizzly Bears");
    roll(game, "chaos");
    const has = (id: ObjectId) => ["menace", "haste"].map((k) => keywords(game, id).has(k));
    expect([mine, theirs, bears].map(has)).toEqual([[true, true], [false, false], [false, false]]);
    nextTurn(game);
    expect(has(mine)).toEqual([false, false]);
  });
});

describe("The Bean", () => {
  it("has each player copy a creature they control as a Reflection too, and none for a player without one", () => {
    const { game, a, b } = beforeWalkingTo("The Bean", { players: 3 });
    const bears = spawn(game, "Grizzly Bears");
    const ogre = spawn(game, "Gray Ogre");
    const giant = spawn(game, "Hill Giant", B);
    const mine = pickPermanents(a, ogre);
    const theirs = pickPermanents(b, giant);
    roll(game, "planeswalker");
    if (mine.offered.length > 0) expect([...mine.offered].sort()).toEqual([bears, ogre].sort());
    if (theirs.offered.length > 0) expect(theirs.offered).toEqual([giant]);
    const copies = tokens(game);
    expect(copies.map((id) => nameAndController(game, id)).sort()).toEqual([
      ["Gray Ogre", A],
      ["Hill Giant", B],
    ]);
    const reads = (id: ObjectId) => [is(game, id, "Reflection"), keywords(game, id).has("shadow")];
    expect(copies.map(reads)).toEqual([[true, true], [true, true]]);
    // In addition to its other types; and what they copied is no Reflection itself.
    expect(is(game, named(game, "Gray Ogre").find((id) => id !== ogre)!, "Ogre")).toBe(true);
    expect([ogre, giant].map(reads)).toEqual([[false, false], [false, false]]);
    // Shadow is the plane's; being a Reflection is the token's own.
    walkAway(game);
    expect(copies.map(reads)).toEqual([[true, false], [true, false]]);
  });

  it("copies a creature you control on chaos, chosen as it resolves, and nothing with none", () => {
    const { game, a } = tableRolling(["chaos", "chaos"], ["The Bean", "Krosa"]);
    lands(game, "Wastes", 1);
    spawn(game, "Hill Giant", B);
    roll(game, "chaos");
    expect(tokens(game)).toEqual([]);
    const bears = spawn(game, "Grizzly Bears");
    pickPermanents(a, bears);
    roll(game, "chaos");
    const [copy] = tokens(game);
    expect(nameAndController(game, copy)).toEqual(["Grizzly Bears", A]);
    expect([is(game, copy, "Bear"), is(game, copy, "Reflection")]).toEqual([true, true]);
    // What the token is made as is copied with it (707.9b).
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1 }, [ref(copy)]);
    const reflections = tokens(game).filter((id) => is(game, id, "Reflection"));
    expect(reflections.reduce((n, id) => n + (game.state.objects[id].stackCount ?? 1), 0)).toBe(2);
  });
});

describe("The Sphere", () => {
  /** Alice attacks with `attacker`, and bob blocks it with a wall that deals no damage. */
  const blocked = ({ game, a, b }: Table, attacker: ObjectId): void => {
    const wall = spawn(game, "Wall of Stone", B);
    b.declareBlockersFn = () => [{ blocker: wall, attacker }];
    a.declareAttackersFn = () => [{ attacker, defender: B }];
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A && s.zones.shared.stack.length === 0);
  };

  it.each([
    ["Hill Giant", 3, 3, 5, 5],
    ["Craw Wurm", 6, 4, 10, 5],
    ["Rumbling Baloth", 4, 4, 5, 5],
    ["Char-Rumbler", -1, 3, 0, 5],
    ["Phyrexian Walker", 0, 3, 0, 5],
  ])("rounds a blocked %s, %i/%i, up to %i/%i", (name, power, toughness, toPower, toToughness) => {
    const t = on("The Sphere");
    const attacker = spawn(t.game, name);
    expect(pt(t.game, attacker)).toEqual({ power, toughness });
    blocked(t, attacker);
    expect(pt(t.game, attacker)).toEqual({ power: toPower, toughness: toToughness });
  });

  it("leaves 5 at 5, counts the counters on it, and lasts", () => {
    const t = on("The Sphere");
    const { game } = t;
    const bears = spawn(game, "Grizzly Bears");
    setCounters(game, bears, "+1/+1", 3);
    blocked(t, bears);
    expect(pt(game, bears)).toEqual({ power: 5, toughness: 5 });
    setCounters(game, bears, "+1/+1", 1);
    expect(pt(game, bears)).toEqual({ power: 6, toughness: 6 });
  });

  it("isn't for a creature nobody blocked, and the bonus outlasts the turn and the plane", () => {
    const t = on("The Sphere");
    const { game, a, b } = t;
    const giant = spawn(game, "Hill Giant");
    const other = spawn(game, "Hill Giant");
    const wall = spawn(game, "Wall of Stone", B);
    b.declareBlockersFn = () => [{ blocker: wall, attacker: giant }];
    attack(game, a, [giant, other]);
    expect([giant, other].map((id) => pt(game, id).power)).toEqual([5, 3]);
    nextTurn(game);
    expect(pt(game, giant)).toEqual({ power: 5, toughness: 5 });
    walkAway(game);
    expect(pt(game, giant)).toEqual({ power: 5 + 2, toughness: 5 + 2 }); // Krosa's +2/+2
  });

  it("amasses Fans 5 on chaos: a red Fan Army, which the next one grows", () => {
    const { game } = tableRolling(["chaos", "chaos"], ["The Sphere", "Krosa"]);
    lands(game, "Wastes", 1);
    roll(game, "chaos");
    const [army] = named(game, "Fan Army Token");
    expect([counters(game, army), pt(game, army), colors(game, army), subtypes(game, army)]).toEqual([
      5,
      { power: 5, toughness: 5 },
      ["R"],
      ["Fan", "Army"],
    ]);
    roll(game, "chaos");
    expect(tokensNamed(game, "Fan Army Token")).toBe(1);
    expect(counters(game, army)).toBe(10);
  });

  it("makes an Army you already have a Fan, and no new one", () => {
    const { game } = beforeChaosOn("The Sphere");
    game.debugApplyEffect(A, { kind: "amass", amount: 2, creatureType: "Zombie" });
    const [army] = named(game, "Army Token");
    expect(colors(game, army)).toEqual(["B"]);
    roll(game, "chaos");
    expect([counters(game, army), is(game, army, "Fan"), is(game, army, "Zombie"), colors(game, army)]).toEqual([7, true, true, ["B"]]);
    expect(tokensNamed(game, "Fan Army Token")).toBe(0);
  });
});

describe("New Coopenna", () => {
  it("makes three flying Pigeons as you arrive and at each upkeep, for whoever's turn it is", () => {
    const { game } = beforeWalkingTo("New Coopenna");
    roll(game, "planeswalker");
    expect([tokensNamed(game, "Pigeon Token", A), tokensNamed(game, "Pigeon Token", B)]).toEqual([3, 0]);
    const [pigeon] = named(game, "Pigeon Token", A);
    expect([pt(game, pigeon), colors(game, pigeon), subtypes(game, pigeon), keywords(game, pigeon).has("flying")]).toEqual([
      { power: 1, toughness: 1 },
      ["W"],
      ["Pigeon"],
      true,
    ]);
    upkeepOf(game, B);
    expect([tokensNamed(game, "Pigeon Token", A), tokensNamed(game, "Pigeon Token", B)]).toEqual([3, 3]);
  });

  it("gives your Pigeons annihilator 2 until end of turn on chaos", () => {
    const { game, a, b } = beforeChaosOn("New Coopenna");
    const pigeon = spawn(game, "Woodland Changeling");
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Wastes", 5, B);
    roll(game, "chaos");
    // A changeling is every creature type, Pigeon among them; Bears are none.
    b.chooseSacrificesFn = (_view, eligible, count) => eligible.slice(0, count);
    attack(game, a, [pigeon, bears]);
    expect(graveyard(game, B)).toHaveLength(2);
    // Alice's next turn: gone.
    toStep(game, "precombat-main", A);
    attack(game, a, [pigeon]);
    expect(graveyard(game, B)).toHaveLength(2);
  });

  it("is a Kindred plane, a Pigeon itself, and no permanent", () => {
    const { game } = on("New Coopenna");
    const [{ object }] = game.state.planechase!.faceUp;
    expect(registryOf(game).get("New Coopenna")).toMatchObject({ types: ["kindred", "plane"], subtypes: ["New Coopenna", "Pigeon"] });
    expect(game.state.zones.shared.battlefield).not.toContain(object);
    expect(faceUpNames(game)).toEqual(["New Coopenna"]);
  });
});

describe("Strixhaven Rivalry", () => {
  const [LOREHOLD, PRISMARI, , SILVERQUILL] = [0, 1, 2, 3, 4];

  it("enrolls each player in turn, each seeing the ones before", () => {
    const { game, a, b, c } = beforeWalkingTo("Strixhaven Rivalry", { players: 3 });
    const asked: PlayerId[] = [];
    for (const [seat, player, pick] of [[a, A, SILVERQUILL], [b, B, PRISMARI], [c, C, PRISMARI]] as const) {
      seat.chooseModesFn = () => {
        asked.push(player);
        return [pick];
      };
    }
    roll(game, "planeswalker");
    expect(asked).toEqual([A, B, C]);
    expect(sides(game)).toEqual({ alice: "Silverquill", bob: "Prismari", carol: "Prismari" });
    walkAway(game);
    expect(sides(game)).toEqual({});
  });

  it("puts a +1/+1 counter for a spell of your college's colors, and for no other", () => {
    const { game, a, b } = beforeWalkingTo("Strixhaven Rivalry");
    pickModes(a, SILVERQUILL);
    pickModes(b, LOREHOLD);
    roll(game, "planeswalker");
    lands(game, "Plains", 2);
    lands(game, "Swamp", 2);
    lands(game, "Mountain", 2);
    const bears = spawn(game, "Grizzly Bears", B);
    const seen = watchTargets(a, () => [bears]);
    cast(game, toHand(game, "Elite Vanguard"));
    expect([counters(game, bears), seen.asked]).toEqual([1, 1]);
    cast(game, toHand(game, "Typhoid Rats"));
    expect(counters(game, bears)).toBe(2);
    // Red is no color of Silverquill's, and an artifact has none.
    cast(game, toHand(game, "Lava Spike"), { targets: [ref(B)] });
    cast(game, toHand(game, "Ornithopter"));
    expect([counters(game, bears), seen.asked]).toEqual([2, 2]);
    // "Up to one": none this time.
    pickTargets(a, null);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Elite Vanguard"));
    expect(counters(game, bears)).toBe(2);
    // Bob's turn: his college is Lorehold.
    nextTurn(game);
    lands(game, "Mountain", 1, B);
    pickTargets(b, bears);
    cast(game, toHand(game, "Lava Spike", B), { player: B, targets: [ref(A)] });
    expect(counters(game, bears)).toBe(3);
  });

  it("has no college for anyone where the game began, so no spell shares a color with one", () => {
    const { game, a } = on("Strixhaven Rivalry");
    const bears = spawn(game, "Grizzly Bears");
    const seen = watchTargets(a, () => [bears]);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Elite Vanguard"));
    expect([seen.asked, counters(game, bears), sides(game)]).toEqual([0, 0, {}]);
  });

  it("doubles each kind of counter on any number of your permanents on chaos", () => {
    const { game, a } = tableRolling(["chaos", "chaos"], ["Strixhaven Rivalry", "Krosa"]);
    lands(game, "Wastes", 1);
    const bears = spawn(game, "Grizzly Bears");
    const ring = spawn(game, "Sol Ring");
    const other = spawn(game, "Grizzly Bears");
    const theirs = spawn(game, "Grizzly Bears", B);
    setCounters(game, bears, "+1/+1", 2);
    setCounters(game, bears, "flying", 1);
    setCounters(game, ring, "charge", 3);
    for (const id of [other, theirs]) setCounters(game, id, "+1/+1", 1);
    const seen = watchTargets(a, () => [bears, ring]);
    roll(game, "chaos");
    expect(seen.offered.flat()).not.toContain(theirs);
    expect([counters(game, bears), counters(game, bears, "flying"), counters(game, ring, "charge")]).toEqual([4, 2, 6]);
    expect([other, theirs].map((id) => counters(game, id))).toEqual([1, 1]);
    // Any number includes none.
    a.chooseTargetsFn = () => [];
    roll(game, "chaos");
    expect(counters(game, bears)).toBe(4);
  });
});

describe("a playtest card's own subtypes", () => {
  it("are known for what they are, so they stay on a creature or an artifact and nothing else", () => {
    expect(["Fan", "Pigeon", "Rondvaartboot"].map((type) => isCreatureType(type))).toEqual([true, true, false]);
    expect([subtypeFitsTypes("Pigeon", ["creature"]), subtypeFitsTypes("Pigeon", ["artifact"])]).toEqual([true, false]);
    expect([subtypeFitsTypes("Rondvaartboot", ["artifact"]), subtypeFitsTypes("Rondvaartboot", ["creature"])]).toEqual([true, false]);
  });
});
