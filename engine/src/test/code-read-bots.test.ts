/**
 * What a read of the whole code found on 2026-12-23 in the bots: questions
 * asked in several places, where one of them answers by an older rule.
 */
import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/index.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, C, D, lands, spawn, table, toHand } from "./harness.js";

/** What `bot` declares for Alice as attackers are asked for: `name→defender`,
 * a stack's tokens counted, sorted. */
function attackOf(game: Game, bot: { declareAttackers: EvalBotController["declareAttackers"] }): string[] {
  game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  const nameOf = (id: PlayerId | ObjectId): string => game.state.objects[id as ObjectId]?.cardName ?? id;
  return bot
    .declareAttackers(game.controllerView(A))
    .map((d) => `${d.count ?? ""}${nameOf(d.attacker)}→${nameOf(d.defender)}`)
    .sort();
}

/** A Siege of Alice's with `defense` counters that Bob protects. */
function siegeOf(game: Game, name: string, defense: number): ObjectId {
  const siege = spawn(game, name);
  game.state.objects[siege].counters.defense = defense;
  game.state.objects[siege].protector = B;
  return siege;
}

describe("a Siege of ours, blocked for by the opponent who protects it (rule 310.9c)", () => {
  /** Alice at 12 life beside Bob, who has no creature, and two players with a
   * wall up and 18 power tapped: what she sends is not there to block. */
  const board = (): Game => {
    const { game } = table({ players: 4, life: 40, deck: "Forest" });
    game.state.turn.number += 20;
    game.state.players[A].life = 12;
    siegeOf(game, "Invasion of Zendikar", 3);
    for (const player of [C, D]) {
      spawn(game, "Wall of Stone", player);
      for (let i = 0; i < 3; i += 1) spawn(game, "Craw Wurm", player, { tapped: true });
    }
    lands(game, "Forest", 4);
    return game;
  };

  it("is attacked by what finishes it", () => {
    // Our own Giants read as the blockers, each attack at it was one into a
    // creature that kills the attacker, and none was ever played out.
    const game = board();
    for (let i = 0; i < 6; i += 1) spawn(game, "Hill Giant");
    const attack = attackOf(game, new EvalBotController(A, game.registry));
    expect(attack.filter((a) => a.endsWith("→Invasion of Zendikar"))).toEqual(["Hill Giant→Invasion of Zendikar"]);
  });

  it("is attacked by as many tokens as finish it", () => {
    const game = board();
    game.state.objects[spawn(game, "Soldier Token")].stackCount = 10;
    const attack = attackOf(game, new EvalBotController(A, game.registry));
    expect(attack.filter((a) => a.endsWith("→Invasion of Zendikar"))).toEqual(["3Soldier Token→Invasion of Zendikar"]);
  });

  it("is worth a trick on another player's creature that attacks it", () => {
    const { game } = table({ players: 3, life: 40, deck: "Forest" });
    game.state.turn.number += 20;
    const siege = siegeOf(game, "Invasion of Ikoria", 3);
    const bears = spawn(game, "Grizzly Bears", C);
    toHand(game, "Giant Growth");
    lands(game, "Forest", 1);
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === C);
    game.dispatch({ type: "declare-attackers", player: C, attackers: [{ attacker: bears, defender: siege }] });
    game.advanceUntil((s) => s.turn.step === "declare-blockers" && s.priority.holder === A && s.awaiting === null);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    expect(action).toMatchObject({ type: "cast-spell", targets: [{ kind: "object", object: bears }] });
  });
});
