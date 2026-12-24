/**
 * Tokens kept as one object against the same tokens kept apart: what a review
 * of 2026-12-24 found by playing random boards both ways. Eight or more
 * identical tokens made at once share an object, seven don't, so most of these
 * ask the same of seven and of ten.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, keywords, lands, nextTurn, pickModes, pt, ref, settle, spawn, table, toHand, tokensNamed } from "./harness.js";

/** `player` creates `n` tokens that are copies of `model`, all at once: what
 * triggers goes on the stack, and nothing resolves. */
function copies(game: Game, model: ObjectId, n: number, player: PlayerId = A): void {
  now(game, { kind: "create-token-copy", of: 0, count: n, who: "you" }, model, player);
}

/** `effect` happens, with what it triggers put on the stack. */
function now(game: Game, effect: EffectSpec, target?: ObjectId, player: PlayerId = A): void {
  game.debugApplyEffect(player, effect, target === undefined ? [] : [ref(target)]);
  game.advanceUntil((s) => s.awaiting !== null || (s.priority.holder !== null && s.pendingTriggers.length === 0));
}

/** The +1/+1 counters on each token named `name`, one number a token. */
function countersOn(game: Game, name: string): number[] {
  return game.state.zones.shared.battlefield
    .map((id) => game.state.objects[id])
    .filter((o) => o.isToken && (o.copyOf ?? o.cardName) === name)
    .flatMap((o) => Array<number>(o.stackCount ?? 1).fill(o.counters["+1/+1"] ?? 0))
    .sort((a, b) => a - b);
}

describe.each([7, 10])("%i tokens that leave together each see the others go (rule 603.10a)", (n) => {
  it("dying: a Treasure to each for every other one (Pitiless Plunderer)", () => {
    const { game } = table();
    copies(game, spawn(game, "Pitiless Plunderer"), n);
    settle(game);
    now(game, { kind: "destroy-all", filter: { type: "creature" } });
    settle(game);
    // The card they copy is one of them.
    expect(tokensNamed(game, "Treasure Token")).toBe((n + 1) * n);
  });

  it("dying, itself or another: each for every one of them (Xathrid Necromancer)", () => {
    const { game } = table();
    copies(game, spawn(game, "Xathrid Necromancer"), n);
    settle(game);
    now(game, { kind: "destroy-all", filter: { type: "creature" } });
    settle(game);
    expect(tokensNamed(game, "Zombie Token")).toBe((n + 1) * (n + 1));
  });

  it("leaving: a Clue to each for every other one with a counter (Angelic Sleuth)", () => {
    const { game } = table();
    copies(game, spawn(game, "Angelic Sleuth"), n);
    settle(game);
    now(game, { kind: "add-counter-all", filter: { token: true }, counter: "+1/+1", amount: 1 });
    now(game, { kind: "return-to-hand-all", filter: { token: true } });
    settle(game);
    // The card stays, and sees them all.
    expect(tokensNamed(game, "Clue Token")).toBe(n * n);
  });
});

describe.each([7, 10])("\"that creature\" is each of %i tokens that entered together to its own trigger", (n) => {
  const powers = (game: Game, name: string): number[] =>
    game.state.zones.shared.battlefield
      .map((id) => game.state.objects[id])
      .filter((o) => o.isToken && (o.copyOf ?? o.cardName) === name)
      .flatMap((o) => Array<number>(o.stackCount ?? 1).fill(pt(game, o.id).power))
      .sort((a, b) => a - b);

  it("all that's done to it is done to one: +2/+0 and haste (Ogre Battledriver)", () => {
    const { game } = table();
    spawn(game, "Ogre Battledriver");
    copies(game, spawn(game, "Grizzly Bears"), n);
    settle(game);
    expect(powers(game, "Grizzly Bears")).toEqual(Array(n).fill(4));
    const bears = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].isToken);
    expect(bears.every((id) => keywords(game, id).has("haste"))).toBe(true);
  });

  it("two triggers for each are two counters on each (Good-Fortune Unicorn, Panharmonicon)", () => {
    const { game } = table();
    spawn(game, "Good-Fortune Unicorn");
    spawn(game, "Panharmonicon");
    copies(game, spawn(game, "Grizzly Bears"), n);
    settle(game);
    expect(countersOn(game, "Grizzly Bears")).toEqual(Array(n).fill(2));
  });

  it("one killed in response takes its counter with it (Good-Fortune Unicorn)", () => {
    const { game } = table();
    spawn(game, "Good-Fortune Unicorn");
    lands(game, "Swamp", 3, B);
    copies(game, spawn(game, "Grizzly Bears"), n);
    const token = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].isToken) as ObjectId;
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Murder", B), { player: B, targets: [ref(token)], settle: false });
    settle(game);
    expect(countersOn(game, "Grizzly Bears")).toEqual(Array(n - 1).fill(1));
  });

  it("one stolen in response still gets its counters (Tribute to the World Tree)", () => {
    const { game } = table();
    spawn(game, "Tribute to the World Tree");
    lands(game, "Island", 4, B);
    copies(game, spawn(game, "Grizzly Bears"), n);
    const hand = game.state.zones.perPlayer[A].hand.length;
    const token = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].isToken) as ObjectId;
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Ray of Command", B), { player: B, targets: [ref(token)], settle: false });
    settle(game);
    expect(countersOn(game, "Grizzly Bears")).toEqual(Array(n).fill(2));
    expect(game.state.zones.perPlayer[A].hand.length).toBe(hand);
  });
});

it("tokens that join others of theirs are the ones that get the counters (Good-Fortune Unicorn)", () => {
  const { game } = table();
  const bears = spawn(game, "Grizzly Bears");
  copies(game, bears, 9);
  settle(game);
  spawn(game, "Good-Fortune Unicorn");
  copies(game, bears, 3);
  settle(game);
  expect(countersOn(game, "Grizzly Bears")).toEqual([...Array<number>(9).fill(0), 1, 1, 1]);
});

it("what each token of a stack does to itself twice, it does to itself (Mephidross Vampire, Delney)", () => {
  for (const n of [7, 12]) {
    const { game } = table();
    spawn(game, "Mephidross Vampire");
    spawn(game, "Delney, Streetwise Lookout");
    // What the tokens deal to their controller, they deal to a creature.
    spawn(game, "Palisade Giant");
    copies(game, spawn(game, "Grizzly Bears"), n);
    settle(game);
    lands(game, "Swamp", 2, B);
    lands(game, "Mountain", 2, B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, toHand(game, "Rakdos Charm", B), { player: B, modes: [2], settle: false });
    settle(game);
    expect(countersOn(game, "Grizzly Bears")).toEqual(Array(n).fill(2));
  }
});

describe.each([7, 10])("what %i tokens each make, they make one after another (rule 608.1)", (n) => {
  it("is counted as many times (Staff of the Storyteller, Peregrin Took)", () => {
    const { game } = table();
    const staff = spawn(game, "Staff of the Storyteller");
    spawn(game, "Peregrin Took");
    const before = game.state.objects[staff].counters.story ?? 0;
    copies(game, spawn(game, "Attended Knight"), n);
    settle(game);
    // The Knights themselves are one event, with a Food; then each Soldier.
    expect(tokensNamed(game, "Soldier Token")).toBe(n);
    expect((game.state.objects[staff].counters.story ?? 0) - before).toBe(n + 1);
    expect(tokensNamed(game, "Food Token")).toBe(n + 1);
  });

  it("sees what the ones before it set off (Cathars' Crusade)", () => {
    const { game } = table();
    copies(game, spawn(game, "Attended Knight"), n);
    spawn(game, "Cathars' Crusade");
    settle(game);
    // The last made has the one counter its own entry brings, the first one more for each since.
    expect(countersOn(game, "Soldier Token")).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  });

  it("is asked for afresh each time: \"if you control no Snakes\" (Ophiomancer), \"the number of creatures you control\" (Chancellor of the Forge)", () => {
    const { game } = table();
    copies(game, spawn(game, "Ophiomancer"), n);
    settle(game);
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "precombat-main" && s.priority.holder !== null);
    expect(tokensNamed(game, "Black Deathtouch Snake Token")).toBe(1);

    const other = table().game;
    const chancellor = spawn(other, "Chancellor of the Forge");
    copies(other, chancellor, n);
    settle(other);
    // The card and n tokens, doubled by each of them.
    expect(tokensNamed(other, "Phyrexian Goblin Token (Haste)")).toBe((n + 1) * (2 ** n - 1));
  });
});

it("what a sweep would deal each token of a stack is dealt to what takes it instead (Palisade Giant)", () => {
  for (const n of [6, 10]) {
    const { game } = table();
    const giant = spawn(game, "Palisade Giant");
    now(game, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 20 }, giant);
    copies(game, spawn(game, "Grizzly Bears"), n);
    now(game, { kind: "damage-all", amount: 1, filter: { type: "creature" } }, undefined, B);
    settle(game);
    // Each token's, their original's, and its own.
    expect(game.state.objects[giant].damageMarked).toBe(n + 2);
  }
});

it("a token made later doesn't join one that is paired (Wolfir Silverheart)", () => {
  const { game, a } = table();
  now(game, { kind: "create-token", token: "Soldier Token", count: 1 });
  spawn(game, "Wolfir Silverheart");
  pickModes(a, 0);
  now(game, { kind: "create-token", token: "Soldier Token", count: 1 });
  settle(game);
  now(game, { kind: "create-token", token: "Soldier Token", count: 1 });
  settle(game);
  const soldiers = game.state.zones.shared.battlefield.map((id) => game.state.objects[id]).filter((o) => o.isToken);
  expect(soldiers.reduce((n, o) => n + (o.stackCount ?? 1), 0)).toBe(3);
  // Rule 702.95a: it is paired with one creature.
  expect(soldiers.filter((o) => pt(game, o.id).power === 5).reduce((n, o) => n + (o.stackCount ?? 1), 0)).toBe(1);
});

it("the legend rule leaves one of ten identical tokens (rule 704.5j)", () => {
  // Ten at once beside nothing of the name; and the token kept over the card.
  const { game } = table();
  now(game, { kind: "create-token", token: "Tuktuk the Returned", count: 10 });
  nextTurn(game);
  expect(tokensNamed(game, "Tuktuk the Returned")).toBe(1);

  const { game: other, a } = table();
  const card = spawn(other, "Tuktuk the Explorer");
  now(other, { kind: "create-token-copy", of: 0, count: 10, who: "you" }, card);
  a.chooseLegendToKeepFn = (_view, _name, options) => options.find((id) => id !== card) as ObjectId;
  nextTurn(other);
  expect(tokensNamed(other, "Tuktuk the Explorer")).toBe(1);
  expect(other.state.objects[card].zone).toBe("graveyard");
});

it("a token of a stack has used up what the stack has, and was dealt what it was (Tolls of War, Fatal Blow)", () => {
  for (const n of [7, 10]) {
    const { game } = table();
    copies(game, spawn(game, "Tolls of War"), n);
    settle(game);
    const allies = tokensNamed(game, "Ally Token");
    const tolls = (): ObjectId => game.state.zones.shared.battlefield.find((id) => game.state.objects[id].copyOf === "Tolls of War") as ObjectId;
    for (let i = 0; i < 2; i += 1) {
      now(game, { kind: "sacrifice-target", target: 0 }, tolls());
      settle(game);
    }
    // Once each turn for each of them and the card.
    expect(tokensNamed(game, "Ally Token") - allies).toBe(n + 1);
  }
  const { game } = table();
  copies(game, spawn(game, "Craw Wurm"), 10);
  game.debugApplyEffect(B, { kind: "damage-all", amount: 1, filter: { token: true } }, [], { source: spawn(game, "Pyrohemia", B) });
  settle(game);
  lands(game, "Swamp", 1);
  const wurm = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].isToken) as ObjectId;
  cast(game, toHand(game, "Fatal Blow"), { targets: [ref(wurm)] });
  expect(tokensNamed(game, "Craw Wurm")).toBe(9);
});

it("\"other Dinosaurs you control have haste\" is said to each token by the rest (Regisaur Alpha)", () => {
  const { game } = table();
  const alpha = spawn(game, "Regisaur Alpha");
  copies(game, alpha, 10);
  settle(game);
  now(game, { kind: "destroy", target: 0 }, alpha);
  const tokens = game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].copyOf === "Regisaur Alpha");
  expect(tokensNamed(game, "Regisaur Alpha")).toBe(10);
  expect(tokens.every((id) => keywords(game, id).has("haste"))).toBe(true);
});

it("ten Cursed Courtiers each get a Role of their own", () => {
  const { game } = table();
  copies(game, spawn(game, "Cursed Courtier"), 10);
  settle(game);
  const roles = game.state.zones.shared.battlefield.map((id) => game.state.objects[id]).filter((o) => o.cardName === "Cursed Role Token");
  expect(new Set(roles.map((o) => o.attachedTo)).size).toBe(10);
});
