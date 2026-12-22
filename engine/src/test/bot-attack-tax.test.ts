/**
 * What the bots attack with behind an attack tax (rule 508.1h: Ghostly Prison,
 * {2} for each creature): the attackers that do the most for the mana there
 * is (`payingTheTax`, `wideLethal`), a kill counted on those alone (v2's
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
