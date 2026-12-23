/**
 * How many attackers v1 sends at a planeswalker or a battle: as few as take
 * its last counter past the creatures that could block for it
 * (`sentAtPermanents`, `fewestFor`), the rest at a player. Loyalty was read as
 * life, so a planeswalker on 1 was "closest to losing" and took the whole
 * team, in v1's play and in every look-ahead of v2's (2026-12-22).
 */

import { describe, expect, it } from "vitest";

import type { AttackerDeclaration } from "../actions.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import { A, B, C, spawn, table } from "./harness.js";

/** Alice's attack, as `name → player or permanent` with a stack's count, sorted. */
function attack(game: Game): string[] {
  game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  const sent = new HeuristicBotController(A, game.registry).declareAttackers(game.controllerView(A)) as readonly AttackerDeclaration[];
  return sent.map((d) => `${d.count ?? ""}${game.state.objects[d.attacker].cardName}→${game.state.objects[d.defender as never]?.cardName ?? d.defender}`).sort();
}

/** Bob with a Jace Beleren on `loyalty`, and Alice's `team`. */
function atJace(loyalty: number, team: readonly string[], players: 2 | 3 = 2): Game {
  const { game } = table({ players });
  game.state.objects[spawn(game, "Jace Beleren", B)].counters.loyalty = loyalty;
  for (const name of team) spawn(game, name);
  return game;
}

describe("v1's attack at a planeswalker", () => {
  it("sends the smallest that finishes it, and the rest at its player", () => {
    expect(attack(atJace(2, ["Craw Wurm", "Grizzly Bears", "Hill Giant"]))).toEqual(["Craw Wurm→bob", "Grizzly Bears→Jace Beleren", "Hill Giant→bob"]);
  });

  it("adds them up where none does it alone", () => {
    expect(attack(atJace(5, ["Grizzly Bears", "Hill Giant"]))).toEqual(["Grizzly Bears→Jace Beleren", "Hill Giant→Jace Beleren"]);
    expect(attack(atJace(5, ["Grizzly Bears", "Hill Giant", "Craw Wurm"]))).toEqual(["Craw Wurm→Jace Beleren", "Grizzly Bears→bob", "Hill Giant→bob"]);
  });

  it("sends one more for each creature that could block for it", () => {
    const game = atJace(2, ["Craw Wurm", "Hill Giant", "Hill Giant"]);
    spawn(game, "Eager Cadet", B);
    expect(attack(game)).toEqual(["Craw Wurm→Jace Beleren", "Hill Giant→Jace Beleren", "Hill Giant→bob"]);
  });

  it("goes at it with everything where everything doesn't kill it", () => {
    expect(attack(atJace(9, ["Grizzly Bears", "Hill Giant"]))).toEqual(["Grizzly Bears→Jace Beleren", "Hill Giant→Jace Beleren"]);
  });

  it("sends part of a token stack, the other tokens at the player with least life", () => {
    const game = atJace(3, [], 3);
    game.state.players[C].life = 12;
    game.state.objects[spawn(game, "Soldier Token")].stackCount = 8;
    expect(attack(game)).toEqual(["3Soldier Token→Jace Beleren", "5Soldier Token→carol"]);
  });

  it("takes one planeswalker, then the next, then the player", () => {
    const game = atJace(2, ["Grizzly Bears", "Hill Giant", "Craw Wurm"]);
    game.state.objects[spawn(game, "Garruk Wildspeaker", B)].counters.loyalty = 3;
    expect(attack(game)).toEqual(["Craw Wurm→bob", "Grizzly Bears→Jace Beleren", "Hill Giant→Garruk Wildspeaker"]);
  });

  it("counts a battle's defense the same way, and its protector's blockers", () => {
    const { game } = table({ players: 3 });
    const siege = spawn(game, "Invasion of Zendikar");
    game.state.objects[siege].counters.defense = 3;
    game.state.objects[siege].protector = B;
    for (const name of ["Craw Wurm", "Hill Giant"]) spawn(game, name);
    expect(attack(game)).toEqual(["Craw Wurm→bob", "Hill Giant→Invasion of Zendikar"]);
    // Our own creature at home is no blocker for it; Bob's is.
    spawn(game, "Eager Cadet", B);
    expect(attack(game)).toEqual(["Craw Wurm→Invasion of Zendikar", "Hill Giant→Invasion of Zendikar"]);
  });
});
