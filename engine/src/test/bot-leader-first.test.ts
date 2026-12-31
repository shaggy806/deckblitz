/**
 * With two opponents left and one of them well ahead, the kill on the other
 * waits for an attack at the leader (`EvalBotController.atTheLeader`,
 * 2026-12-23). Played on to the end over the same deals, the attack at the
 * leader won 10 ± 4 points of win chance more at 89 such kills.
 */

import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, lands, spawn, table } from "./harness.js";

/** Alice, on 40, about to attack with three Hill Giants (3/3). Bob is far
 * ahead of Carol: nine Forests to her three, `tapped` Craw Wurms that attacked
 * last turn, and `home` to block with. She has nothing, and on 8 is dead to
 * all three. */
function behindBob(home: readonly string[], opts: { tapped?: number; players?: 3 | 4; bob?: number; carol?: number; with?: readonly string[] } = {}): Game {
  const { game } = table({ players: opts.players ?? 3, deck: "Forest" });
  for (let i = 0; i < 3; i += 1) spawn(game, "Hill Giant");
  for (const name of opts.with ?? []) spawn(game, name);
  lands(game, "Forest", 4);
  lands(game, "Forest", 9, B);
  for (let i = 0; i < (opts.tapped ?? 4); i += 1) spawn(game, "Craw Wurm", B, { tapped: true });
  for (const name of home) spawn(game, name, B);
  lands(game, "Forest", 3, C);
  game.state.players[A].life = 40;
  game.state.players[B].life = opts.bob ?? 30;
  game.state.players[C].life = opts.carol ?? 8;
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
  return game;
}

/** Whom Alice's bot attacks, and with how many. */
function attacked(game: Game, leaderFirst?: number): Partial<Record<PlayerId, number>> {
  const bot = new EvalBotController(A, game.registry, leaderFirst === undefined ? {} : { leaderFirst });
  const at: Partial<Record<PlayerId, number>> = {};
  for (const { defender } of bot.declareAttackers(game.controllerView(A))) {
    const player = defender as PlayerId;
    at[player] = (at[player] ?? 0) + 1;
  }
  return at;
}

describe("a kill on the weaker of two opponents, with the other well ahead", () => {
  it("waits for an attack at the leader", () => {
    // One 1/1 blocks one Giant and dies; six damage comes through.
    const game = behindBob(["Llanowar Elves"]);
    expect(attacked(game, Infinity)).toEqual({ [C]: 3 });
    expect(attacked(game)).toEqual({ [B]: 3 });
  });

  it("is made where the leader's blockers stop that attack", () => {
    expect(attacked(behindBob(["Craw Wurm", "Craw Wurm"], { tapped: 2 }))).toEqual({ [C]: 3 });
  });

  it.each(["Krenko, Mob Boss", "Mentor of the Meek"])("is made where that attack is no more than a trade for %s", (blocker) => {
    const { game } = table({ players: 3, deck: "Forest" });
    spawn(game, "Trained Armodon");
    lands(game, "Forest", 4);
    lands(game, "Forest", 9, B);
    for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm", B, { tapped: true });
    spawn(game, blocker, B);
    lands(game, "Forest", 3, C);
    game.state.players[A].life = 60;
    game.state.players[C].life = 3;
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === A);
    expect(attacked(game)).toEqual({ [C]: 1 });
  });

  it("is made with nobody that far ahead", () => {
    expect(attacked(behindBob(["Llanowar Elves"]), 1000)).toEqual({ [C]: 3 });
  });

  it("is made where it wins the game", () => {
    // Two at Carol and one at Bob, and both are dead.
    expect(attacked(behindBob([], { bob: 3, carol: 6 }))).toEqual({ [B]: 1, [C]: 2 });
  });

  it("is made beside it by a creature that attack can spare", () => {
    // Two Memnites for Carol's last two, where the kill as it's first found
    // takes a Giant along and most of the power with it.
    const game = behindBob(["Llanowar Elves"], { carol: 2, with: ["Memnite", "Memnite"] });
    const at = attacked(game);
    expect(at[C]).toBeGreaterThan(0);
    expect(at[B]).toBe(3);
  });

  it("still waits where it would take the heart of that attack", () => {
    const game = behindBob(["Llanowar Elves"], { carol: 4, with: ["Memnite"] });
    expect(attacked(game)[C]).toBeUndefined();
  });

  it("is made with a third opponent still in", () => {
    const game = behindBob(["Llanowar Elves"], { players: 4 });
    expect(attacked(game)).toEqual(attacked(game, Infinity));
  });
});

it("an attack at the weaker of two that doesn't kill them stays as it was", () => {
  const game = behindBob(["Llanowar Elves"], { carol: 15 });
  expect(attacked(game)).toEqual({ [C]: 3 });
});
