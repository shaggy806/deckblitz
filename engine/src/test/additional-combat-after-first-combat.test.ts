/**
 * "After the first combat phase this turn, there's an additional combat
 * phase" (`additional-combat`'s `afterFirstCombat`, rule 500.8): made in the
 * precombat main phase, it comes straight after the turn's first combat
 * phase, with no main phase between; "at the beginning of that combat" is a
 * delayed ability on that one phase.
 *
 * Proving card: Swinging Ship.
 */

import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { B, lightUp, settle, spawn, table, toStep, type Table } from "./harness.js";

/** One attack, in every combat, by the creatures given that are untapped. */
function alwaysAttack(t: Table, attackers: readonly ObjectId[]): void {
  t.a.declareAttackersFn = () =>
    attackers
      .filter((id) => t.game.state.objects[id].tapped !== true)
      .map((attacker) => ({ attacker, defender: B }));
}

/** A Swinging Ship of alice's, visited by every roll. */
function ship(game: Game): ObjectId {
  const id = spawn(game, "Swinging Ship");
  lightUp(game, id, [1, 2, 3, 4, 5, 6]);
  return id;
}

describe("Swinging Ship", () => {
  it("adds a combat straight after the first, untapping what attacked as it begins", () => {
    const t = table();
    const { game } = t;
    ship(game);
    const bear = spawn(game, "Grizzly Bears");
    const sat = spawn(game, "Grizzly Bears");
    toStep(game, "precombat-main");
    settle(game);
    game.state.objects[sat].tapped = true;
    expect(game.state.combatsAfterFirstCombat?.length).toBe(1);
    const before = game.state.players[B].life;
    alwaysAttack(t, [bear]);
    game.advanceUntil((s) => s.turn.step === "end-combat");
    expect(game.state.turn.combatPhases).toBe(1);
    expect(game.state.objects[bear].tapped).toBe(true);
    // No main phase between the two combats.
    const mains = game.state.turn.mainPhases;
    game.advanceUntil((s) => (s.turn.combatPhases ?? 0) === 2 && s.turn.step === "begin-combat" && s.zones.shared.stack.length > 0);
    expect(game.state.turn.mainPhases).toBe(mains);
    settle(game);
    expect(game.state.objects[bear].tapped).toBe(false);
    // It never attacked, so it stays tapped.
    expect(game.state.objects[sat].tapped).toBe(true);
    game.advanceUntil((s) => s.turn.step === "postcombat-main");
    expect(game.state.turn.combatPhases).toBe(2);
    expect(game.state.objects[bear].attacksThisTurn).toBe(2);
    expect(game.state.players[B].life).toBe(before - 4);
    // Then the turn goes on as it would have: no third combat.
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.combatPhases).toBe(2);
  });

  it("visited twice before the first combat ends: two more combats, one at a time", () => {
    const t = table();
    const { game } = t;
    ship(game);
    ship(game);
    const bear = spawn(game, "Grizzly Bears");
    toStep(game, "precombat-main");
    settle(game);
    alwaysAttack(t, [bear]);
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.combatPhases).toBe(3);
    expect(game.state.objects[bear].attacksThisTurn).toBe(3);
  });

  it("a combat owed after the first is gone with the turn", () => {
    const t = table();
    const { game } = t;
    ship(game);
    toStep(game, "precombat-main");
    settle(game);
    expect(game.state.combatsAfterFirstCombat?.length).toBe(1);
    // Alice's combat comes and goes; bob's turn owes nothing.
    toStep(game, "precombat-main", B);
    expect(game.state.combatsAfterFirstCombat).toBeUndefined();
    game.advanceUntil((s) => s.turn.step === "end");
    expect(game.state.turn.combatPhases).toBe(1);
  });
});
