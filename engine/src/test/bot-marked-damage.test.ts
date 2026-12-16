import { describe, expect, it } from "vitest";

import { combatCreatures } from "../bot/combat-math.js";
import { HeuristicBotController } from "../controller.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, spawn, table } from "./harness.js";

/**
 * Damage stays marked until cleanup (rule 120.6), so a creature hurt earlier
 * in the turn dies to less in its next combat. Vein Ripper, a 6/5 with 4
 * damage on it, blocked a 4/1 as though it would live (the user's Liliana
 * game, 352VY-1 turn 30, 2026-12-15).
 */
const hurt = (game: Game, id: ObjectId, damage: number): ObjectId => {
  game.state.objects[id].damageMarked = damage;
  return id;
};

describe("damage already marked", () => {
  it("counts in a combat this turn, and not in a later one", () => {
    const { game } = table();
    const angel = hurt(game, spawn(game, "Serra Angel"), 3);
    const read = (thisTurn: boolean) =>
      combatCreatures(game.state, game.registry, A, false, false, thisTurn).find((c) => c.id === angel);
    expect(read(true)).toMatchObject({ lethal: 1, toughness: 4 });
    expect(read(false)).toMatchObject({ lethal: 4, toughness: 4 });
  });

  it("is read by v1's blocks, on both sides", () => {
    const blocks = (ours: readonly [string, number][], attacker: readonly [string, number]): string[] => {
      const { game } = table();
      // Bob's turn first: the damage is gone at the cleanup before it.
      game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === B && s.turn.step === "precombat-main" && s.priority.holder === B);
      const mine = ours.map(([name, damage]) => hurt(game, spawn(game, name), damage));
      const theirs = hurt(game, spawn(game, attacker[0], B), attacker[1]);
      game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
      game.dispatch({ type: "declare-attackers", player: B, attackers: [{ attacker: theirs, defender: A }] });
      game.advanceUntil((s) => s.awaiting?.kind === "blockers" && s.awaiting.player === A);
      const action = new HeuristicBotController(A, game.registry).act(game.controllerView(A));
      if (action.type !== "declare-blockers") throw new Error(`asked to block, answered ${action.type}`);
      return action.blocks.map((b) => ours[mine.indexOf(b.blocker)]?.[0] ?? "?");
    };
    // The hurt 4/4 would die to a 3/3 it would otherwise stop for nothing.
    expect(blocks([["Serra Angel", 3]], ["Hill Giant", 0])).toEqual([]);
    expect(blocks([["Serra Angel", 0]], ["Hill Giant", 0])).toEqual(["Serra Angel"]);
    // And a 1/1 finishes off a 6/4 with 3 on it.
    expect(blocks([["Llanowar Elves", 0]], ["Craw Wurm", 3])).toEqual(["Llanowar Elves"]);
    expect(blocks([["Llanowar Elves", 0]], ["Craw Wurm", 0])).toEqual([]);
  });
});
