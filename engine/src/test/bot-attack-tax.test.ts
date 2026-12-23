/**
 * What the bots attack with behind an attack tax (rule 508.1h: Ghostly Prison,
 * {2} for each creature) or a cap (Silent Arbiter): the attackers that do the
 * most for the mana and the seats there are (`withinTheLimits`,
 * `wideLethal`), a kill counted on those alone (v2's
 * `alphaStrike` too), and the rest at whoever costs nothing. The mana went on
 * the creatures that had been out the longest, and the others stayed home (a
 * judged game, 2026-12-22).
 */

import { describe, expect, it } from "vitest";

import type { AttackerDeclaration } from "../actions.js";
import { EvalBotController } from "../bot/eval-bot.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, C, lands, spawn, table } from "./harness.js";

/** Alice's attack, as `name → player` with a stack's count, sorted. */
function attack(game: Game, bot: "v1" | "v2" = "v1"): string[] {
  game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  const seat = bot === "v1" ? new HeuristicBotController(A, game.registry) : new EvalBotController(A, game.registry);
  const sent = seat.declareAttackers(game.controllerView(A)) as readonly AttackerDeclaration[];
  return sent.map((d) => `${d.count ?? ""}${game.state.objects[d.attacker].cardName}→${d.defender}`).sort();
}

describe("v1's attack behind a Ghostly Prison", () => {
  it("pays for the hardest hitter, not the one that has been out longest", () => {
    const { game } = table({ players: 2 });
    spawn(game, "Ghostly Prison", B);
    spawn(game, "Grizzly Bears");
    spawn(game, "Craw Wurm");
    lands(game, "Forest", 3);
    expect(attack(game)).toEqual(["Craw Wurm→bob"]);
  });

  it("sends what it can't pay for at a player who costs nothing", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Ghostly Prison", B);
    game.state.players[B].life = 10;
    spawn(game, "Grizzly Bears");
    spawn(game, "Craw Wurm");
    lands(game, "Forest", 2);
    expect(attack(game)).toEqual(["Craw Wurm→bob", "Grizzly Bears→carol"]);
  });

  it("sends as many tokens of a stack as it pays for", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Ghostly Prison", B);
    game.state.players[B].life = 10;
    const soldiers = game.debugSpawn("Soldier Token", A, "battlefield", { summoningSick: false });
    game.state.objects[soldiers].stackCount = 5;
    lands(game, "Plains", 5);
    expect(attack(game)).toEqual(["2Soldier Token→bob", "3Soldier Token→carol"]);
  });

  it("calls it a kill only on the attackers it pays for", () => {
    const board = (forests: number): string[] => {
      const { game } = table({ players: 2 });
      spawn(game, "Ghostly Prison", B);
      game.state.players[B].life = 6;
      for (let i = 0; i < 2; i += 1) spawn(game, "Serra Angel", B);
      for (let i = 0; i < 4; i += 1) spawn(game, "Hill Giant");
      lands(game, "Mountain", forests);
      return attack(game);
    };
    expect(board(8)).toEqual(Array<string>(4).fill("Hill Giant→bob"));
    expect(board(6)).toEqual([]);
  });
});

describe("v1's attack under a cap", () => {
  const under = (cap: string, creatures: readonly string[]): string[] => {
    const { game } = table({ players: 3 });
    spawn(game, cap, B);
    game.state.players[B].life = 10;
    for (const name of creatures) spawn(game, name);
    return attack(game);
  };

  it("sends the best one of a Silent Arbiter's, and the best two at a Crawlspace", () => {
    expect(under("Silent Arbiter", ["Grizzly Bears", "Craw Wurm", "Hill Giant"])).toEqual(["Craw Wurm→bob"]);
    expect(under("Crawlspace", ["Grizzly Bears", "Craw Wurm", "Hill Giant"])).toEqual(["Craw Wurm→bob", "Grizzly Bears→carol", "Hill Giant→bob"]);
  });
});

describe("v1's kill", () => {
  /** Attackers that would die to the blocker, so only a kill sends them. */
  const kill = (creatures: readonly string[], life: number, blocker: string): string[] => {
    const { game } = table({ players: 3 });
    game.state.players[B].life = life;
    for (const player of [B, C]) spawn(game, blocker, player);
    for (const name of creatures) spawn(game, name);
    return attack(game);
  };

  it("counts double strike", () => {
    expect(kill(["Boros Swiftblade", "Boros Swiftblade"], 2, "Hill Giant")).toEqual(["Boros Swiftblade→bob", "Boros Swiftblade→bob"]);
    expect(kill(["Boros Swiftblade", "Boros Swiftblade"], 3, "Hill Giant")).toEqual([]);
  });

  it("counts what tramples over a blocker, and what a blocker can't block", () => {
    expect(kill(["Colossal Dreadmaw"], 5, "Typhoid Rats")).toEqual(["Colossal Dreadmaw→bob"]);
    expect(kill(["Colossal Dreadmaw"], 6, "Typhoid Rats")).toEqual([]);
    // Protection from red: nothing there can block it, so it goes, a kill or
    // not (it stayed home from the player on 3 until 2026-12-23).
    expect(kill(["Silver Knight"], 2, "Hill Giant")).toEqual(["Silver Knight→bob"]);
    expect(kill(["Silver Knight"], 3, "Hill Giant")).toEqual(["Silver Knight→bob"]);
  });
});

describe("v2's kill behind a Ghostly Prison", () => {
  it("is made of the attackers the mana pays for", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Ghostly Prison", B);
    game.state.players[B].life = 11;
    game.state.players[C].life = 40;
    for (let i = 0; i < 2; i += 1) spawn(game, "Grizzly Bears");
    for (let i = 0; i < 2; i += 1) spawn(game, "Craw Wurm");
    lands(game, "Forest", 4);
    expect(attack(game, "v2").filter((d) => d.endsWith("bob"))).toEqual(["Craw Wurm→bob", "Craw Wurm→bob"]);
  });
});
