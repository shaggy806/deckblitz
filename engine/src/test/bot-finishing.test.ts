/**
 * A turn's triggers and its attack read together as one player's death
 * (`bot/finishing.ts`, `EvalBotController.finishers` and `finishOn`,
 * 2026-12-22): each trigger is worth more at a creature it kills, and between
 * them they were 38 damage at a player on 29 (the user's game 2MH9R-1 turn 23).
 */

import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { EvalBotOptions } from "../bot/eval-bot.js";
import { finish } from "../bot/finishing.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, lands, spawn, table, toHand } from "./harness.js";

/** Alice at her main phase with Terror of the Peaks (5/4) and Drakuseth, Maw
 * of Flames (7/7) ready to attack, and a Craw Wurm just cast beside them: its
 * six damage waits for a target. Twelve more comes in the air, and Drakuseth's
 * attack deals four to anything: 22 between them at one player. Bob has a Craw
 * Wurm of his own, Carol two Serra Angels. */
function sixToAim(bobsLife: number): Game {
  const { game } = table({ players: 3, deck: "Forest" });
  spawn(game, "Terror of the Peaks");
  spawn(game, "Drakuseth, Maw of Flames");
  lands(game, "Forest", 6);
  spawn(game, "Craw Wurm", B);
  for (let i = 0; i < 2; i += 1) spawn(game, "Serra Angel", C);
  game.state.players[B].life = bobsLife;
  game.state.players[C].life = 40;
  game.state.zones.perPlayer[A].hand = [];
  const wurm = toHand(game, "Craw Wurm");
  game.dispatch({ type: "cast-spell", player: A, card: wurm });
  game.advanceUntil((s) => s.awaiting?.kind === "choose-targets" && s.awaiting.player === A);
  return game;
}

/** Alice's second player, Bob, on `life` behind two Craw Wurms, with Thor, God
 * of Thunder out ("whenever you cast a noncreature spell, Thor deals damage
 * equal to that spell's mana value to any target"), a Serra Angel beside him,
 * `mana` Mountains and `hand`. Carol has two Serra Angels. */
function underThor(life: number, mana: number, hand: readonly string[], { attacks = false } = {}): Game {
  const { game } = table({ players: 3, deck: "Forest" });
  for (const name of ["Thor, God of Thunder", "Serra Angel"]) spawn(game, name, A, { sick: !attacks });
  lands(game, "Mountain", mana);
  for (let i = 0; i < 2; i += 1) spawn(game, "Craw Wurm", B);
  for (let i = 0; i < 2; i += 1) spawn(game, "Serra Angel", C);
  game.state.players[B].life = life;
  game.state.players[C].life = 40;
  game.state.zones.perPlayer[A].hand = [];
  for (const card of hand) toHand(game, card);
  return game;
}

/** What the six damage goes at: a player, or a card's name. */
function aimedAt(game: Game, action: Action): string {
  if (action.type !== "choose-targets") return action.type;
  const [target] = action.targets;
  return target?.kind === "object" ? (game.state.objects[target.object]?.cardName ?? "?") : (target?.player ?? "none");
}

/** Alice's bot at every question of hers until the turn ends, the others
 * blocking as bots do. */
function playedOut(game: Game, options: EvalBotOptions = {}): { readonly first: string; readonly dead: readonly PlayerId[] } {
  const bot = new EvalBotController(A, game.registry, options);
  const others = new Map([B, C].map((p) => [p, new EvalBotController(p, game.registry)]));
  const turn = game.state.turn.number;
  let first: string | null = null;
  for (let i = 0; i < 200 && !game.state.result.over && game.state.turn.number === turn; i += 1) {
    const player = game.state.awaiting?.player ?? game.state.priority.holder;
    if (player === null || player === undefined) break;
    const action = (others.get(player) ?? bot).act(game.controllerView(player));
    first ??= aimedAt(game, action);
    game.dispatch(action);
    game.advanceUntil((s) => s.awaiting !== null || s.priority.holder !== null || s.turn.number !== turn);
  }
  return { first: first ?? "nothing", dead: [B, C].filter((p) => game.state.players[p].hasLost) };
}

describe("a kill made by this turn's triggers and its attack together", () => {
  it("is begun with the first of them and carried through", () => {
    // No one of the three does it, and each trigger alone is worth more at
    // the Wurm or an Angel it kills.
    expect(playedOut(sixToAim(22))).toEqual({ first: B, dead: [B] });
  });

  it("isn't begun where it falls one short", () => {
    const game = sixToAim(23);
    expect(finish(game.state, game.registry, A, B)).toBeNull();
    expect(playedOut(game).first).not.toBe(B);
  });

  it("isn't begun where a blocker stops part of it", () => {
    const game = sixToAim(22);
    spawn(game, "Serra Angel", B);
    expect(playedOut(game).dead).toEqual([]);
  });

  it("is made by the cards in hand too, two artifacts under Thor", () => {
    // Hedron Archive is four of it and Mind Stone two; each alone is worth
    // more at a Craw Wurm.
    expect(playedOut(underThor(6, 6, ["Hedron Archive", "Mind Stone"])).dead).toEqual([B]);
  });

  it("isn't begun where the cards fall one short, or the mana does", () => {
    for (const game of [underThor(7, 6, ["Hedron Archive", "Mind Stone"]), underThor(6, 5, ["Loxodon Warhammer", "Vulshok Morningstar", "Sword of Vengeance"])]) {
      expect(finish(game.state, game.registry, A, B, { hand: new Set(game.state.zones.perPlayer[A].hand) })).toBeNull();
      expect(playedOut(game).dead).toEqual([]);
    }
  });

  it("is made with them before a wipe that would take our own", () => {
    // Blasphemous Act is nine at Bob as it is cast, and thirteen at Thor.
    const game = underThor(6, 7, ["Blasphemous Act", "Hedron Archive", "Mind Stone"]);
    for (let i = 0; i < 2; i += 1) spawn(game, "Air Elemental", A, { sick: true });
    expect(playedOut(game).dead).toEqual([B]);
    const ours = game.state.zones.shared.battlefield.map((id) => game.state.objects[id]!).filter((o) => o.controller === A);
    expect(ours.map((o) => o.cardName)).toEqual(expect.arrayContaining(["Thor, God of Thunder", "Serra Angel", "Air Elemental"]));
  });

  it("is made by the attack and then the cards", () => {
    // Nine in the air and six by the cards; neither is fifteen alone.
    expect(playedOut(underThor(15, 6, ["Hedron Archive", "Mind Stone"], { attacks: true })).dead).toEqual([B]);
  });

  it("spends nothing on a player who dies to the attack anyway", () => {
    // With Carol well ahead the attack would go at her and leave Bob for
    // next turn (`leaderFirst`); here it is his death that's asked about.
    const { first, dead } = playedOut(sixToAim(12), { leaderFirst: Infinity });
    expect(first).not.toBe(B);
    expect(dead).toEqual([B]);
  });
});
