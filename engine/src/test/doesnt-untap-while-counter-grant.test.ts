/**
 * Dread Wight: "At end of combat, put a paralyzation counter on each creature
 * blocking or blocked by this creature and tap those creatures. Each of those
 * creatures doesn't untap during its controller's untap step for as long as
 * it has a paralyzation counter on it. Each of those creatures gains '{4}:
 * Remove a paralyzation counter from this creature.'" — no engine code: an
 * `asItResolves` `restrict` with `{ whileCounter }` (rule 611.2b) and a
 * `grant-activated-all` over the same creatures.
 */
import { describe, expect, it } from "vitest";

import { B, activate, counters, lands, nextTurn, spawn, table, toStep } from "./harness.js";

describe("doesn't untap while it has a counter, with a granted removal (Dread Wight)", () => {
  it("paralyzes its blocker, which stays tapped until the counter is removed", () => {
    const { game, a, b } = table();
    const wight = spawn(game, "Dread Wight");
    const bystander = spawn(game, "Llanowar Elves", B);
    // 0/8: it survives the block.
    const blocker = spawn(game, "Wall of Stone", B);
    a.declareAttackersFn = () => [{ attacker: wight, defender: B }];
    b.declareBlockersFn = () => [{ blocker, attacker: wight }];
    toStep(game, "postcombat-main");
    expect(counters(game, blocker, "paralyzation")).toBe(1);
    expect(game.state.objects[blocker].tapped).toBe(true);
    expect(counters(game, bystander, "paralyzation")).toBe(0);
    a.declareAttackersFn = () => [];
    b.declareBlockersFn = () => [];
    // Bob's untap step: it stays tapped.
    nextTurn(game);
    expect(game.state.objects[blocker].tapped).toBe(true);
    // Its granted {4}: remove the counter; it untaps in the next untap step.
    lands(game, "Swamp", 4, B);
    activate(game, blocker, 0, { player: B });
    expect(counters(game, blocker, "paralyzation")).toBe(0);
    nextTurn(game);
    nextTurn(game);
    expect(game.state.objects[blocker].tapped).toBe(false);
  });

  it("does nothing at an end of combat it wasn't blocked in", () => {
    const { game, a } = table();
    const wight = spawn(game, "Dread Wight");
    const other = spawn(game, "Grizzly Bears", B);
    a.declareAttackersFn = () => [{ attacker: wight, defender: B }];
    toStep(game, "postcombat-main");
    expect(counters(game, other, "paralyzation")).toBe(0);
    expect(game.state.objects[other].tapped).toBe(false);
  });
});
