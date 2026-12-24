/**
 * What the evaluation reads of a permanent that will leave by itself
 * (`bot/running-out.ts`: Sagas, vanishing, fading), and of what a player has
 * that no permanent shows (rad counters, experience, the Ring, speed).
 */

import { describe, expect, it } from "vitest";

import { combatCreatures } from "../bot/combat-math.js";
import { DEFAULT_WEIGHTS, evaluateState } from "../bot/evaluate.js";
import { turnsLeft } from "../bot/running-out.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, B, nextTurn, spawn, table } from "./harness.js";

/** `name` out under `player` on these counters. */
function out(name: string, counters: Record<string, number>, player: PlayerId = B): { readonly game: Game; readonly left: number; readonly score: number } {
  const { game } = table({ life: 40 });
  const id = spawn(game, name, player);
  game.state.objects[id]!.counters = { ...counters };
  invalidateComputedCache();
  return {
    game,
    left: turnsLeft(game.state, game.registry, game.state.objects[id]!),
    score: evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS),
  };
}

describe("a permanent that runs out", () => {
  it("counts the turns it has left", () => {
    expect([1, 2].map((lore) => out("History of Benalia", { lore }).left)).toEqual([1, 0]);
    expect([3, 1].map((time) => out("Keldon Marauders", { time }).left)).toEqual([2, 0]);
    expect([3, 0].map((fade) => out("Blastoderm", { fade }).left)).toEqual([3, 0]);
    expect(out("Craw Wurm", {}).left).toBe(Infinity);
    // It comes back as Reflection of Kiki-Jiki.
    expect(out("Fable of the Mirror-Breaker", { lore: 2 }).left).toBe(Infinity);
  });

  it("counts none for one that has lost its abilities, which stays", () => {
    for (const [name, counters] of [["Summon: Bahamut", { lore: 3 }], ["Blastoderm", { fade: 0 }]] as const) {
      const { game, left } = out(name, counters);
      const id = game.battlefield.find((o) => game.state.objects[o]!.cardName === name)!;
      expect(left).toBe(0);
      spawn(game, "Humility");
      expect(turnsLeft(game.state, game.registry, game.state.objects[id]!)).toBe(Infinity);
    }
  });

  it("agrees with the game about the last of them", () => {
    const { game } = out("Blastoderm", { fade: 0 });
    const there = (): boolean => game.state.zones.shared.battlefield.some((id) => game.state.objects[id]!.cardName === "Blastoderm");
    expect(there()).toBe(true);
    nextTurn(game);
    expect(there()).toBe(false);
  });

  it("is worth less the fewer they are, on either side", () => {
    expect(out("History of Benalia", { lore: 2 }).score).toBeGreaterThan(out("History of Benalia", { lore: 1 }).score + 1);
    expect(out("Blastoderm", { fade: 0 }).score).toBeGreaterThan(out("Blastoderm", { fade: 3 }).score + 1);
    expect(out("Blastoderm", { fade: 0 }, A).score).toBeLessThan(out("Blastoderm", { fade: 3 }, A).score - 1);
  });

  it("isn't in the swing back once it won't be there for it", () => {
    const swings = (fade: number): boolean => {
      const { game } = out("Blastoderm", { fade });
      return combatCreatures(game.state, game.registry, B, false, true).some((c) => c.canAttack);
    };
    expect(swings(1)).toBe(true);
    expect(swings(0)).toBe(false);
  });
});

describe("what a player has built up", () => {
  const score = (change: (player: Game["state"]["players"][PlayerId]) => void, whose: PlayerId): number => {
    const { game } = table({ life: 40 });
    change(game.state.players[whose]!);
    return evaluateState(game.state, game.registry, A, DEFAULT_WEIGHTS);
  };
  const even = score(() => {}, A);

  it("counts rad counters as life on its way out", () => {
    expect(score((p) => (p.counters.rad = 10), B)).toBeGreaterThan(even + 2);
    expect(score((p) => (p.counters.rad = 10), A)).toBeLessThan(even - 2);
    // Nearly dead to them at 12.
    expect(score((p) => ((p.life = 12), (p.counters.rad = 10)), A)).toBeLessThan(score((p) => (p.life = 12), A) - 5);
  });

  it("counts experience, the Ring, speed and the city's blessing", () => {
    for (const gain of [
      (p: Game["state"]["players"][PlayerId]) => (p.counters.experience = 3),
      (p: Game["state"]["players"][PlayerId]) => (p.ringTemptations = 2),
      (p: Game["state"]["players"][PlayerId]) => (p.speed = 3),
      (p: Game["state"]["players"][PlayerId]) => (p.citysBlessing = true),
    ]) {
      expect(score(gain, A)).toBeGreaterThan(even + 1);
      expect(score(gain, B)).toBeLessThan(even - 1);
    }
  });
});
