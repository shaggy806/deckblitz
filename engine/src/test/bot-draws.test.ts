/**
 * What a card drawn costs the bots, and what they pay for one: the life an
 * opponent's Sheoldred takes (`draw-toll.ts`), an {X} that draws for each
 * (`drawsWorthPaying`), and a token copy of a card worth its cost
 * (`copyWorth`). All from games read by eye, 2026-12-22.
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { HeuristicBotController } from "../controller.js";
import { drawToll } from "../draw-toll.js";
import { effectWorth } from "../effect-worth.js";
import { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, lands, nextTurn, spawn, table, toHand } from "./harness.js";

const answer = (game: Game, player: PlayerId = A): Action => new HeuristicBotController(player, game.registry).act(game.controllerView(player));

describe("the life a draw costs", () => {
  it("is what each opponent's permanents take for it, and what our own take from everybody", () => {
    const { game } = table({ players: 3 });
    const toll = (player: PlayerId): number => drawToll(game.state, game.registry, player);
    expect(toll(A)).toBe(0);
    spawn(game, "Sheoldred, the Apocalypse", B);
    expect([toll(A), toll(B), toll(C)]).toEqual([2, 0, 2]);
    spawn(game, "Spiteful Visions", C);
    expect([toll(A), toll(B), toll(C)]).toEqual([3, 1, 3]);
    // One aimed wherever its controller likes isn't the drawer's to count.
    spawn(game, "Orcish Bowmasters", B);
    expect(toll(A)).toBe(3);
  });

  it("stops a \"you may draw\" before it kills", () => {
    const asked = (life: number): Action => {
      const { game } = table({ players: 3, deck: "Forest" });
      spawn(game, "Consecrated Sphinx");
      spawn(game, "Sheoldred, the Apocalypse", B);
      game.state.players[A].life = life;
      nextTurn(game, "upkeep");
      game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
      return answer(game);
    };
    expect(asked(40)).toMatchObject({ type: "choose-modes", modes: [0] });
    expect(asked(4)).toMatchObject({ type: "choose-modes", modes: [] });
  });

  it("and a draw spell", () => {
    const casts = (life: number): boolean => {
      const { game } = table({ players: 2, deck: "Forest" });
      lands(game, "Island", 3);
      spawn(game, "Sheoldred, the Apocalypse", B);
      game.state.players[A].life = life;
      game.state.zones.perPlayer[A].hand = [];
      toHand(game, "Divination");
      return answer(game).type === "cast-spell";
    };
    expect([casts(20), casts(4)]).toEqual([true, false]);
  });
});

describe("Well of Lost Dreams", () => {
  /** What v1 pays of the X, four life gained in alice's main phase with ten
   * lands and `hand` in hand. */
  const pays = (hand: readonly string[]): number => {
    const game = Game.create({
      seed: 1,
      registry: table().game.registry,
      decks: [A, B].map((player) => ({ player, cards: Array<string>(60).fill("Forest") })),
    });
    game.advanceUntil((s) => s.turn.step === "precombat-main" && s.priority.holder === A);
    game.state.zones.perPlayer[A].hand = [];
    spawn(game, "Well of Lost Dreams");
    lands(game, "Plains", 10);
    const nectar = toHand(game, "Sacred Nectar");
    for (const card of hand) toHand(game, card);
    game.dispatch({ type: "cast-spell", player: A, card: nectar, targets: [] });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
    const action = answer(game);
    if (action.type !== "choose-modes") throw new Error("not asked");
    return action.modes.length === 0 ? 0 : (action.xValue ?? 0);
  };

  it("is paid in full with an empty hand", () => {
    expect(pays([])).toBe(4);
  });

  it("but not for cards past what the hand holds, nor over the spell the mana casts", () => {
    expect(pays(Array<string>(9).fill("Emrakul, the Aeons Torn"))).toBe(0);
    expect(pays([...Array<string>(6).fill("Emrakul, the Aeons Torn"), "Felidar Sovereign"])).toBeLessThan(4);
  });
});

describe("a token copy of the card a trigger is about", () => {
  it("is worth the card and the mana it saves", () => {
    const { game } = table({ players: 3 });
    const worth = (name: string): number =>
      effectWorth(
        { kind: "create-token-copy", of: "trigger-object", count: 1, who: "you" },
        { state: game.state, me: A, controller: A, targets: [], cards: game.registry, triggerObject: toHand(game, name) },
      );
    expect(worth("Elesh Norn, Grand Cenobite")).toBeGreaterThan(worth("Grizzly Bears"));
    expect(worth("Grizzly Bears")).toBeGreaterThan(1.5);
  });

  it("so Hashaton, Scarab's Fist's is paid for", () => {
    const { game } = table({ players: 3, deck: "Forest" });
    lands(game, "Island", 6);
    spawn(game, "Hashaton, Scarab's Fist");
    const loot = toHand(game, "Careful Study");
    game.state.zones.perPlayer[A].hand = [loot, toHand(game, "Elesh Norn, Grand Cenobite"), toHand(game, "Craw Wurm")];
    game.dispatch({ type: "cast-spell", player: A, card: loot, targets: [] });
    // The scripted seat discards from the front: the two creatures.
    game.advanceUntil((s) => s.awaiting?.kind === "choose-modes");
    expect(answer(game)).toMatchObject({ type: "choose-modes", modes: [0] });
  });
});
