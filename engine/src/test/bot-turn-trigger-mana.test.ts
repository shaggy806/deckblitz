import { describe, expect, it } from "vitest";

import { engineScore } from "../bot/features.js";
import { manaPerTurn, turnTriggerMana } from "../target-polarity.js";
import { B, registryOf, spawn, table } from "./harness.js";

// Mana a trigger adds on each of its controller's turns is mana a turn, as a
// tap ability's is (`turnTriggerMana`, part of `manaPerTurn`). Read off tap
// abilities alone, Karolina Dean, Runaway's five a turn counted for nothing
// (the judge, 2026-12-19: Spit Flame at the 2/4 beside her, 41 points worse).

describe("mana a trigger adds every turn", () => {
  const { game } = table();
  const registry = registryOf(game);
  const of = (name: string): number => turnTriggerMana(registry.get(name));

  it("counts a main-phase trigger, and one whose mana lasts the turn", () => {
    expect(of("Karolina Dean, Runaway")).toBe(5);
    expect(of("Sakura-Tribe Springcaller")).toBe(1);
    expect(manaPerTurn(registry.get("Karolina Dean, Runaway"))).toBe(5);
  });

  it("doesn't count mana lost as the upkeep ends, mana every player gets, or a tap ability", () => {
    expect(of("Braid of Fire")).toBe(0);
    expect(of("Eladamri's Vineyard")).toBe(0);
    expect(of("Sol Ring")).toBe(0);
    expect(manaPerTurn(registry.get("Sol Ring"))).toBe(2);
  });

  it("makes its permanent an engine an instant doesn't wait for", () => {
    const karolina = spawn(game, "Karolina Dean, Runaway", B);
    const elves = spawn(game, "Llanowar Elves", B);
    expect(engineScore(game.state, registry, karolina)).toBeGreaterThanOrEqual(1);
    expect(engineScore(game.state, registry, elves)).toBe(0);
  });
});
