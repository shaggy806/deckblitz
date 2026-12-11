/**
 * The bots' division of an attacker's combat damage among its blockers
 * (`HeuristicBotController.assignCombatDamage`, `worthiestKills`): where it
 * can't kill every blocker, the kills worth the most, not the cheapest to
 * make (a live report, 2026-12-10: Kodama of the West Tree killed a Goblin
 * token and left Ironwill Forger). Rule 510.1c lets it divide any way.
 */
import { describe, expect, it } from "vitest";

import { HeuristicBotController, standardDamageAssignment } from "../controller.js";
import type { DamageAssignmentAsk } from "../controller.js";
import type { ObjectId } from "../primitives.js";
import { A, B, registryOf, spawn, table } from "./harness.js";

function ask(attacker: ObjectId, blockers: readonly ObjectId[], power: number, lethal: readonly number[], extra: Partial<DamageAssignmentAsk> = {}): DamageAssignmentAsk {
  return { attacker, blockers, power, lethal, trample: false, indestructible: blockers.map(() => false), ...extra };
}

describe("the bots' damage split", () => {
  it("kills the 3/3 rather than the 1/1 when 3 damage can kill only one", () => {
    const { game } = table();
    const attacker = spawn(game, "Grizzly Bears", A);
    const forger = spawn(game, "Hill Giant", B);
    const goblin = spawn(game, "Llanowar Elves", B);
    const offer = ask(attacker, [forger, goblin], 3, [3, 1]);
    expect(standardDamageAssignment(offer)).toEqual([2, 1]);
    const bot = new HeuristicBotController(A, registryOf(game));
    expect(bot.assignCombatDamage(game.controllerView(A), offer)).toEqual([3, 0]);
  });

  it("picks the best set of kills among three blockers", () => {
    const { game } = table();
    const attacker = spawn(game, "Grizzly Bears", A);
    // 5 damage: the Giant (3) and the Bears (2) beat the Elves and the Bears.
    const elves = spawn(game, "Llanowar Elves", B);
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", B);
    const bot = new HeuristicBotController(A, registryOf(game));
    expect(bot.assignCombatDamage(game.controllerView(A), ask(attacker, [elves, bears, giant], 5, [1, 2, 3]))).toEqual([0, 2, 3]);
  });

  it("wastes no lethal damage on an indestructible blocker", () => {
    const { game } = table();
    const attacker = spawn(game, "Grizzly Bears", A);
    const giant = spawn(game, "Hill Giant", B);
    const elves = spawn(game, "Llanowar Elves", B);
    const bot = new HeuristicBotController(A, registryOf(game));
    const answer = bot.assignCombatDamage(game.controllerView(A), ask(attacker, [giant, elves], 3, [3, 1], { indestructible: [true, false] }));
    expect(answer).toEqual([2, 1]);
  });

  it("keeps the standard split where every blocker dies, trampling the rest over", () => {
    const { game } = table();
    const attacker = spawn(game, "Grizzly Bears", A);
    const giant = spawn(game, "Hill Giant", B);
    const elves = spawn(game, "Llanowar Elves", B);
    const bot = new HeuristicBotController(A, registryOf(game));
    const offer = ask(attacker, [giant, elves], 6, [3, 1], { trample: true });
    expect(bot.assignCombatDamage(game.controllerView(A), offer)).toEqual(standardDamageAssignment(offer));
  });
});
