/**
 * A loop of mandatory actions is a draw (rules 104.4b, 732.4): a test card
 * whose trigger sets itself off forever ("whenever a token you control
 * enters, create a 1/1 Soldier token") ends the game in a draw once the
 * resolutions with nobody acting repeat one cycle, rather than running the
 * engine into its tick budget. A loop that ends by itself isn't a draw. A loop
 * that goes round on a player's "you may" isn't one either (104.4b): once its
 * cycle has repeated, that player must choose differently (732.3), and their
 * next "you may" is a no, and a copy's targets stay as they are (707.10c).
 * Where a no is what it goes round on (two Charismatic Conquerors), their next
 * is a yes. One whose choices can't stop it — a target chosen each round — is
 * a draw after that.
 */

import { describe, expect, it } from "vitest";

import { defineCard } from "../cards/define.js";
import { createDefaultRegistry } from "../cards/registry.js";
import { ScriptedController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");

const TEST_TOKEN_LOOP = defineCard({
  name: "Test Endless Muster",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: "Whenever a token you control enters, create a 1/1 white Soldier creature token.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { token: true } },
      targets: [],
      effect: { kind: "create-token", token: "Soldier Token", count: 1 },
      resolve: null,
      text: "Whenever a token you control enters, create a 1/1 white Soldier creature token.",
    },
  ],
});

const TEST_MAY_LOOP = defineCard({
  name: "Test Optional Muster",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: "Whenever a token you control enters, you may create a 1/1 white Soldier creature token.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { token: true } },
      targets: [],
      effect: { kind: "may", prompt: "Create a Soldier?", effect: { kind: "create-token", token: "Soldier Token", count: 1 } },
      resolve: null,
      text: "Whenever a token you control enters, you may create a 1/1 white Soldier creature token.",
    },
  ],
});

const TEST_IDLE_OFFER = defineCard({
  name: "Test Generous Muster",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: "Whenever a token you control enters, you may draw a card. Create a 1/1 white Soldier creature token.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { token: true } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "may", prompt: "Draw a card?", effect: { kind: "draw", amount: 1 } },
          { kind: "create-token", token: "Soldier Token", count: 1 },
        ],
      },
      resolve: null,
      text: "Whenever a token you control enters, you may draw a card. Create a 1/1 white Soldier creature token.",
    },
  ],
});

const TEST_TARGET_LOOP = defineCard({
  name: "Test Restless Muster",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: "Whenever a token you control enters, create a 1/1 white Soldier creature token and untap target permanent.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { token: true } },
      targets: ["permanent"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "create-token", token: "Soldier Token", count: 1 },
          { kind: "untap", target: 0 },
        ],
      },
      resolve: null,
      text: "Whenever a token you control enters, create a 1/1 white Soldier creature token and untap target permanent.",
    },
  ],
});

const makeGame = (seats?: { readonly a: ScriptedController; readonly b: ScriptedController }) => {
  const registry = createDefaultRegistry();
  registry.register(TEST_TOKEN_LOOP);
  registry.register(TEST_MAY_LOOP);
  registry.register(TEST_TARGET_LOOP);
  registry.register(TEST_IDLE_OFFER);
  const game = Game.create({
    ...(seats !== undefined ? { controllers: { [A]: seats.a, [B]: seats.b } } : {}),
    seed: 1,
    shuffle: false,
    registry,
    rules: { skipFirstDraw: false, maxLandsPerTurn: 99, maxHandSize: 99 },
    decks: [
      { player: A, cards: Array<string>(40).fill("Plains") },
      { player: B, cards: Array<string>(40).fill("Plains") },
    ],
  });
  game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
  return game;
};

/** Alice casts Raise the Alarm: two Soldier tokens enter. */
const startWithTokens = (game: Game): void => {
  for (let i = 0; i < 2; i += 1) game.debugSpawn("Plains", A, "battlefield");
  const card = game.debugSpawn("Raise the Alarm", A, "hand");
  game.dispatch({ type: "cast-spell", player: A, card, targets: [] });
};

describe("a loop of mandatory actions (rule 104.4b)", () => {
  it("ends the game in a draw", () => {
    const game = makeGame();
    game.debugSpawn("Test Endless Muster", A, "battlefield");
    // A token entering starts it — each Soldier's entering makes the next —
    // and from then on everyone only passes.
    startWithTokens(game);
    game.advanceUntil((s) => s.result.over);
    // Ended where the loop is, not by someone losing turns later.
    expect(game.state.turn.number).toBe(1);
    expect(game.state.result).toMatchObject({ over: true, winner: null });
    expect(game.state.result.reason).toMatch(/104\.4b/);
  });

  it("a loop on a player's 'you may' isn't a draw: they must stop it, and do", () => {
    const seats = { a: new ScriptedController(A), b: new ScriptedController(B) };
    seats.a.chooseModesFn = () => [0]; // always "yes"
    const game = makeGame(seats);
    game.debugSpawn("Test Optional Muster", A, "battlefield");
    startWithTokens(game);
    game.advanceUntil((s) => s.result.over || (s.zones.shared.stack.length === 0 && s.awaiting === null));
    expect(game.state.result.over).toBe(false);
    expect(game.state.zones.shared.stack).toHaveLength(0);
  });

  it("a loop whose choices can't stop it — a target each round — is a draw", () => {
    const seats = { a: new ScriptedController(A), b: new ScriptedController(B) };
    const game = makeGame(seats);
    game.debugSpawn("Test Restless Muster", A, "battlefield");
    startWithTokens(game);
    game.advanceUntil((s) => s.result.over);
    expect(game.state.turn.number).toBe(1);
    expect(game.state.result).toMatchObject({ over: true, winner: null });
    expect(game.state.result.reason).toMatch(/104\.4b/);
  });

  it("a loop on a copy's new targets isn't a draw: they are left as they are, and it stops", () => {
    // Twincast on Alice's own Twincast, the copy aimed at that Twincast every
    // time: each makes one more copy. She may leave a copy's targets alone
    // (rule 707.10c), so the loop holds an optional action (104.4b).
    const seats = { a: new ScriptedController(A), b: new ScriptedController(B) };
    const game = makeGame(seats);
    for (const land of ["Island", "Island", "Island", "Island", "Mountain"]) game.debugSpawn(land, A, "battlefield");
    const bolt = game.debugSpawn("Lightning Bolt", A, "hand");
    const first = game.debugSpawn("Twincast", A, "hand");
    const second = game.debugSpawn("Twincast", A, "hand");
    let asked = 0;
    seats.a.chooseTargetsFn = () => {
      asked += 1;
      return [{ kind: "object", object: first }];
    };
    game.dispatch({ type: "cast-spell", player: A, card: bolt, targets: [{ kind: "player", player: B }] });
    game.dispatch({ type: "cast-spell", player: A, card: first, targets: [{ kind: "object", object: bolt }] });
    game.dispatch({ type: "cast-spell", player: A, card: second, targets: [{ kind: "object", object: first }] });
    game.advanceUntil((s) => s.result.over || (s.zones.shared.stack.length === 0 && s.awaiting === null));
    expect(asked).toBeGreaterThan(400);
    expect(game.state.result.over).toBe(false);
    expect(game.state.zones.shared.stack).toHaveLength(0);
    // The Bolt, the last copy's Bolt and the first Twincast's.
    expect(game.state.players[B].life).toBe(11);
  });

  it("two Charismatic Conquerors whose players never tap anything: the active player must, and the game goes on", () => {
    // Each Vampire enters untapped under one player and has the other make the
    // next, until someone taps theirs. Nobody has to want to (732.3).
    for (const [first, second] of [[A, B], [B, A]] as const) {
      const seats = { a: new ScriptedController(A), b: new ScriptedController(B) };
      let asked = 0;
      for (const seat of [seats.a, seats.b]) {
        seat.chooseModesFn = () => {
          asked += 1;
          return [];
        };
      }
      const game = makeGame(seats);
      game.debugSpawn("Charismatic Conqueror", first, "battlefield");
      game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null);
      game.debugSpawn("Charismatic Conqueror", second, "battlefield");
      startWithTokens(game);
      game.advanceUntil((s) => s.result.over || (s.zones.shared.stack.length === 0 && s.awaiting === null));
      expect(game.state.result.over).toBe(false);
      expect(game.state.zones.shared.stack).toHaveLength(0);
      // Long before a loop that nobody could stop would be called a draw.
      expect(asked).toBeLessThan(500);
      const tapped = game.state.zones.shared.battlefield.map((id) => game.state.objects[id]).filter((o) => o.tapped && o.isToken);
      expect(tapped.length).toBeGreaterThan(0);
      expect(tapped.every((o) => o.controller === A)).toBe(true);
    }
  });

  it("a no that does nothing is no part of the loop: nobody is made to say yes to it", () => {
    // The Muster makes a Soldier for each Soldier whatever she says to the
    // card it offers first.
    const seats = { a: new ScriptedController(A), b: new ScriptedController(B) };
    let asked = 0;
    seats.a.chooseModesFn = () => {
      asked += 1;
      return [];
    };
    const game = makeGame(seats);
    game.debugSpawn("Test Generous Muster", A, "battlefield");
    const library = game.state.zones.perPlayer[A].library.length;
    startWithTokens(game);
    game.advanceUntil((s) => s.result.over);
    expect(asked).toBeGreaterThan(300);
    expect(game.state.zones.perPlayer[A].library).toHaveLength(library);
    expect(game.state.result).toMatchObject({ over: true, winner: null });
  });

  it("a great many triggers waiting at once are no loop: each is still theirs to refuse", () => {
    const seats = { a: new ScriptedController(A), b: new ScriptedController(B) };
    seats.a.chooseModesFn = () => [];
    const game = makeGame(seats);
    game.debugSpawn("Charismatic Conqueror", B, "battlefield");
    // Secure the Wastes for 150: as many Warriors enter together.
    for (let i = 0; i < 151; i += 1) game.debugSpawn("Plains", A, "battlefield");
    const card = game.debugSpawn("Secure the Wastes", A, "hand");
    game.dispatch({ type: "cast-spell", player: A, card, targets: [], xValue: 150 });
    game.advanceUntil((s) => s.result.over || (s.zones.shared.stack.length === 0 && s.awaiting === null));
    expect(game.state.result.over).toBe(false);
    const tokens = game.state.zones.shared.battlefield.map((id) => game.state.objects[id]).filter((o) => o.isToken);
    expect(tokens.filter((o) => o.controller === A && o.tapped)).toHaveLength(0);
    expect(tokens.filter((o) => o.controller === B).reduce((n, o) => n + (o.stackCount ?? 1), 0)).toBe(150);
  });

  it("isn't a draw while there's no loop: a token entering once", () => {
    const game = makeGame();
    startWithTokens(game);
    game.advanceUntil((s) => s.zones.shared.stack.length === 0 && s.awaiting === null);
    expect(game.state.result.over).toBe(false);
  });
});
