/**
 * The `{ lastToDamageYou }` player: whoever controlled, as it dealt it, the
 * source of the last damage dealt this turn to the effect's controller by a
 * source matching a filter (the journal's `damage` entries, each source as it
 * was) — Suffocation's "the controller of the last red instant or sorcery
 * spell that dealt damage to you this turn". Its cast condition is the
 * `damaged-by` journal word over the same filter.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, C, cast, hand, lands, life, nextTurn, ref, spawn, table, toHand, toStep } from "./harness.js";

/** Every other seat passes until `player` holds priority. */
function passTo(game: Game, player: PlayerId): void {
  while (game.state.priority.holder !== player) {
    game.dispatch({ type: "pass-priority", player: game.state.priority.holder! });
  }
}

describe("Suffocation", () => {
  it("deals 4 damage to the controller of the last red instant or sorcery spell that dealt damage to you", () => {
    const { game } = table({ players: 3 });
    lands(game, "Island", 2);
    lands(game, "Mountain", 1, B);
    lands(game, "Mountain", 1, C);
    const suffocation = toHand(game, "Suffocation");
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Lightning Bolt", B), { player: B, targets: [ref(A)] });
    passTo(game, C);
    cast(game, toHand(game, "Shock", C), { player: C, targets: [ref(A)] });
    expect(life(game, A)).toBe(15);
    passTo(game, A);
    cast(game, suffocation);
    expect(life(game, C)).toBe(16);
    expect(life(game, B)).toBe(20);
  });

  it("a red sorcery counts, and the card comes at the next turn's upkeep", () => {
    const { game } = table();
    lands(game, "Island", 2);
    lands(game, "Mountain", 1, B);
    const suffocation = toHand(game, "Suffocation");
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Lava Spike", B), { player: B, targets: [ref(A)] });
    passTo(game, A);
    cast(game, suffocation);
    expect(life(game, B)).toBe(16);
    const before = hand(game, A).length;
    nextTurn(game);
    // The upkeep's card, then the draw step's.
    expect(game.state.turn.step).toBe("precombat-main");
    expect(hand(game, A).length).toBe(before + 2);
  });

  it("can't be cast when only a red creature dealt you damage", () => {
    const { game, b } = table();
    lands(game, "Island", 2);
    const goblin = spawn(game, "Raging Goblin", B);
    const suffocation = toHand(game, "Suffocation");
    nextTurn(game);
    b.declareAttackersFn = () => [{ attacker: goblin, defender: A }];
    game.advanceUntil((s) => s.turn.step === "postcombat-main" && s.priority.holder === B);
    b.declareAttackersFn = () => [];
    expect(life(game, A)).toBe(19);
    passTo(game, A);
    expect(() => cast(game, suffocation)).toThrow();
  });

  it("can't be cast when you weren't dealt damage this turn", () => {
    const { game } = table();
    lands(game, "Island", 2);
    expect(() => cast(game, toHand(game, "Suffocation"))).toThrow();
  });
});
