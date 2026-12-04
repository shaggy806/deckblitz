import { describe, expect, it } from "vitest";

import { Game } from "../game.js";
import type { GameConfig } from "../game.js";
import { asPlayerId } from "../primitives.js";
import { COMMANDER_RULES } from "../state.js";

const A = asPlayerId("alice");
const B = asPlayerId("bob");
const C = asPlayerId("carol");

const deck = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => (i % 2 === 0 ? "Forest" : "Grizzly Bears"));

const newGame = (overrides: Partial<GameConfig> = {}): Game =>
  Game.create({
    seed: 42,
    mulligans: true,
    decks: [
      { player: A, cards: deck(40) },
      { player: B, cards: deck(40) },
    ],
    ...overrides,
  });

const deciding = (taken = 0) => ({ taken, step: "decide" as const });

/** Alice declares a mulligan and Bob keeps: Alice's is taken, and she's the
 * only one left deciding, so each of her later mulligans is taken at once. */
const aliceAlone = (game: Game): void => {
  game.dispatch({ type: "mulligan", player: A, keep: false });
  game.dispatch({ type: "mulligan", player: B, keep: true });
};

describe("mulligans (opt-in via GameConfig.mulligans)", () => {
  it("does nothing to Game.create's default behavior when the flag is omitted", () => {
    const game = Game.create({
      seed: 42,
      decks: [
        { player: A, cards: deck(40) },
        { player: B, cards: deck(40) },
      ],
    });
    expect(game.state.awaiting).toBeNull();
    expect(game.state.turn.number).toBe(1);
    expect(game.state.turn.step).toBe("untap");
  });

  it("asks the starting player first, then each other player in turn order (rule 103.5)", () => {
    const game = newGame();
    expect(game.state.turn.number).toBe(0);
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: A,
      hands: { alice: deciding(), bob: deciding() },
    });
    expect(game.legalActions(A)).toEqual([{ kind: "mulligan", count: 0 }]);
    expect(game.legalActions(B)).toEqual([]);
    expect(() => game.dispatch({ type: "mulligan", player: B, keep: true })).toThrow(/declares after alice/);
  });

  it("starts from the starting player, wherever they sit", () => {
    const game = newGame({
      startingPlayer: B,
      decks: [
        { player: A, cards: deck(40) },
        { player: B, cards: deck(40) },
        { player: C, cards: deck(40) },
      ],
    });
    expect(game.state.awaiting?.player).toBe(B);
    game.dispatch({ type: "mulligan", player: B, keep: true });
    expect(game.state.awaiting?.player).toBe(C);
    game.dispatch({ type: "mulligan", player: C, keep: true });
    expect(game.state.awaiting?.player).toBe(A);
  });

  it("a player who has kept is removed from the phase; it ends when all have", () => {
    const game = newGame();
    game.dispatch({ type: "mulligan", player: A, keep: true });
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: B,
      hands: { bob: deciding() },
    });
    expect(game.legalActions(A)).toEqual([]);

    game.dispatch({ type: "mulligan", player: B, keep: true });
    expect(game.state.awaiting).toBeNull();
    expect(game.state.turn.number).toBe(1);
    expect(game.state.turn.step).toBe("untap");
    expect(game.handOf(A)).toHaveLength(7);
    expect(game.handOf(B)).toHaveLength(7);
  });

  it("a declared mulligan waits for the rest of the table, then all are taken at once", () => {
    const game = newGame();
    const aHand = [...game.handOf(A)];
    const bHand = [...game.handOf(B)];
    game.dispatch({ type: "mulligan", player: A, keep: false });
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: B,
      hands: { alice: { taken: 0, step: "declared" }, bob: deciding() },
    });
    // Nothing taken yet: Bob declares over the table as it is.
    expect([...game.handOf(A)]).toEqual(aHand);
    expect(game.events.some((e) => e.type === "mulligan-taken")).toBe(false);
    expect(game.legalActions(A)).toEqual([]);

    game.dispatch({ type: "mulligan", player: B, keep: false });
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: A,
      hands: { alice: deciding(1), bob: deciding(1) },
    });
    expect([...game.handOf(A)]).not.toEqual(aHand);
    expect([...game.handOf(B)]).not.toEqual(bHand);
    expect(game.handOf(A)).toHaveLength(7);
    expect(game.events.filter((e) => e.type === "mulligan-taken").map((e) => e.type === "mulligan-taken" && e.player)).toEqual([A, B]);
  });

  it("one player mulliganing doesn't touch another player's hand", () => {
    const game = newGame();
    const bHand = [...game.handOf(B)];
    aliceAlone(game);
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: A,
      hands: { alice: deciding(1) },
    });
    expect(game.handOf(A)).toHaveLength(7);
    expect([...game.handOf(B)]).toEqual(bHand);
    const mulliganEvents = game.events.filter((e) => e.type === "mulligan-taken");
    expect(mulliganEvents).toEqual([
      { ...mulliganEvents[0], type: "mulligan-taken", player: A, count: 1 },
    ]);
  });

  it("is uncapped: repeated mulligans keep incrementing the count", () => {
    const game = newGame();
    aliceAlone(game);
    game.dispatch({ type: "mulligan", player: A, keep: false });
    game.dispatch({ type: "mulligan", player: A, keep: false });
    expect((game.state.awaiting as { hands: Record<string, unknown> }).hands.alice).toEqual(
      deciding(3),
    );
  });

  it("keeping after mulligans asks to put that many cards on the bottom", () => {
    const game = newGame();
    aliceAlone(game);
    game.dispatch({ type: "mulligan", player: A, keep: false });
    game.dispatch({ type: "mulligan", player: A, keep: true });

    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: A,
      hands: { alice: { taken: 2, step: "bottom" } },
    });
    expect(game.legalActions(A)).toEqual([
      { kind: "put-on-bottom", count: 2, from: [...game.handOf(A)] },
    ]);
    // The hand is still 7 until the bottoming actually happens.
    expect(game.handOf(A)).toHaveLength(7);
  });

  it("a player bottoming doesn't hold up the next declaration", () => {
    const game = newGame();
    game.dispatch({ type: "mulligan", player: A, keep: false });
    game.dispatch({ type: "mulligan", player: B, keep: false });
    game.dispatch({ type: "mulligan", player: A, keep: true });
    // Bob declares now, and Alice may bottom beside him.
    expect(game.state.awaiting?.player).toBe(B);
    expect(game.legalActions(A)).toMatchObject([{ kind: "put-on-bottom", count: 1 }]);
    expect(game.legalActions(B)).toMatchObject([{ kind: "mulligan", count: 1 }]);
    game.dispatch({ type: "mulligan", player: B, keep: true });
    game.dispatch({ type: "put-on-bottom", player: B, cards: [game.handOf(B)[0]] });
    game.dispatch({ type: "put-on-bottom", player: A, cards: [game.handOf(A)[0]] });
    expect(game.state.awaiting).toBeNull();
    expect(game.state.turn.number).toBe(1);
  });

  it("rejects putting the wrong number of cards, a duplicate, or a card not in hand", () => {
    const game = newGame();
    aliceAlone(game);
    game.dispatch({ type: "mulligan", player: A, keep: false });
    game.dispatch({ type: "mulligan", player: A, keep: true });
    const hand = [...game.handOf(A)];

    expect(() =>
      game.dispatch({ type: "put-on-bottom", player: A, cards: [] }),
    ).toThrow(/must put exactly 2/);
    expect(() =>
      game.dispatch({ type: "put-on-bottom", player: A, cards: [hand[0], hand[0]] }),
    ).toThrow(/same card twice/);
    expect(() =>
      game.dispatch({
        type: "put-on-bottom",
        player: A,
        cards: [hand[0], game.handOf(B)[0]],
      }),
    ).toThrow(/not in hand/);
  });

  it("bottoming moves the chosen cards to the library's bottom and finishes that player", () => {
    const game = newGame();
    aliceAlone(game);
    game.dispatch({ type: "mulligan", player: A, keep: true });
    const hand = [...game.handOf(A)];
    const bottomed = hand[0];

    game.dispatch({ type: "put-on-bottom", player: A, cards: [bottomed] });

    expect(game.handOf(A)).toHaveLength(6);
    expect(game.libraryOf(A)).toHaveLength(34);
    expect(game.libraryOf(A).at(-1)).toBe(bottomed);
    expect(game.state.awaiting).toBeNull();
    expect(game.state.turn.number).toBe(1);
  });

  it("a 3-player game — asked in turn order, a mulligan taken once the last has declared", () => {
    const game = Game.create({
      seed: 7,
      mulligans: true,
      decks: [
        { player: A, cards: deck(40) },
        { player: B, cards: deck(40) },
        { player: C, cards: deck(40) },
      ],
    });
    expect(game.legalActions(A)).toEqual([{ kind: "mulligan", count: 0 }]);
    expect(game.legalActions(B)).toEqual([]);
    expect(game.legalActions(C)).toEqual([]);
    game.dispatch({ type: "mulligan", player: A, keep: true });
    game.dispatch({ type: "mulligan", player: B, keep: false });
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: C,
      hands: { bob: { taken: 0, step: "declared" }, carol: deciding() },
    });
    game.dispatch({ type: "mulligan", player: C, keep: true });
    expect(game.state.awaiting).toEqual({
      kind: "mulligan",
      player: B,
      hands: { bob: deciding(1) },
    });
    game.dispatch({ type: "mulligan", player: B, keep: true });
    game.dispatch({ type: "put-on-bottom", player: B, cards: [game.handOf(B)[0]] });
    expect(game.state.turn.number).toBe(1);
  });

  it("freeFirstMulligan waives the bottoming on the first mulligan only", () => {
    const game = newGame({ rules: { freeFirstMulligan: true } });
    game.dispatch({ type: "mulligan", player: A, keep: true });
    game.dispatch({ type: "mulligan", player: B, keep: false });
    game.dispatch({ type: "mulligan", player: B, keep: true });

    // First mulligan is free -- straight past the "bottom" step, same as
    // never having mulliganed at all.
    expect(game.state.awaiting).toBeNull();
    expect(game.handOf(B)).toHaveLength(7);
    expect(game.libraryOf(B)).toHaveLength(33);

    const again = newGame({ rules: { freeFirstMulligan: true } });
    again.dispatch({ type: "mulligan", player: A, keep: true });
    again.dispatch({ type: "mulligan", player: B, keep: false });
    again.dispatch({ type: "mulligan", player: B, keep: false });
    again.dispatch({ type: "mulligan", player: B, keep: true });

    // Second mulligan owes 1 card (2 taken - 1 free), not 2.
    expect(again.legalActions(B)).toEqual([
      { kind: "put-on-bottom", count: 1, from: [...again.handOf(B)] },
    ]);
    again.dispatch({ type: "put-on-bottom", player: B, cards: [again.handOf(B)[0]] });
    expect(again.state.awaiting).toBeNull();
    expect(again.state.turn.number).toBe(1);
    expect(again.handOf(B)).toHaveLength(6);
  });

  it("works alongside a configured commander, which stays in the command zone throughout", () => {
    const game = Game.create({
      seed: 1,
      mulligans: true,
      decks: [
        { player: A, cards: deck(40), commanders: ["Atraxa, Praetors' Voice"] },
        { player: B, cards: deck(40) },
      ],
    });
    const commanderId = game.state.zones.shared.command.find(
      (id) => game.state.objects[id].owner === A,
    )!;

    aliceAlone(game);
    game.dispatch({ type: "mulligan", player: A, keep: true });
    game.dispatch({ type: "put-on-bottom", player: A, cards: [game.handOf(A)[0]] });

    expect(game.state.objects[commanderId].zone).toBe("command");
    expect(game.state.turn.number).toBe(1);
  });

  describe("the free mulligan under the Commander rules (rule 103.5c)", () => {
    it("is free only in a multiplayer game", () => {
      expect(newGame({ rules: COMMANDER_RULES }).state.rules.freeFirstMulligan).toBe(false);
      expect(
        newGame({
          rules: COMMANDER_RULES,
          decks: [
            { player: A, cards: deck(40) },
            { player: B, cards: deck(40) },
            { player: C, cards: deck(40) },
          ],
        }).state.rules.freeFirstMulligan,
      ).toBe(true);
    });

    it("costs a card from the first mulligan at two players", () => {
      const game = newGame({ rules: COMMANDER_RULES });
      aliceAlone(game);
      game.dispatch({ type: "mulligan", player: A, keep: true });
      expect(game.legalActions(A)).toEqual([{ kind: "put-on-bottom", count: 1, from: [...game.handOf(A)] }]);
    });
  });
});
