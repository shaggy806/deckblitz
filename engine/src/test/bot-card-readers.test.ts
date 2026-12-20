/**
 * The bots' card readers on the shapes `bot:tags` found them missing
 * (2026-12-20): removal aimed at "target permanent", a spell taken off the
 * stack without a counter, and token copies.
 */
import { describe, expect, it } from "vitest";
import { answersAPermanent, isAnswer, isRemoval, tokenRate } from "../bot/features.js";
import { table } from "./harness.js";

describe("the bots' card readers", () => {
  const { game } = table();
  const def = (name: string) => game.registry.get(name);

  it("reads removal of a permanent of any type as creature removal", () => {
    for (const name of ["Beast Within", "Generous Gift", "Chaos Warp", "Abrupt Decay", "Despark", "Dismember"]) {
      expect(isRemoval(def(name)), name).toBe(true);
    }
    // Typed to artifacts and enchantments: no creature.
    for (const name of ["Fracture", "Return to Dust", "Naturalize"]) expect(isRemoval(def(name)), name).toBe(false);
  });

  it("reads a modal spell's mode as an answer to a permanent, and nonartifact as no artifact", () => {
    expect(answersAPermanent(def("Abrade"))).toBe(true);
    expect(answersAPermanent(def("Go for the Throat"))).toBe(false);
  });

  it("reads a spell bounced or exiled off the stack as an answer", () => {
    for (const name of ["Reprieve", "Mindbreak Trap", "Venser, Shaper Savant", "Aven Interrupter"]) {
      expect(isAnswer(def(name)), name).toBe(true);
    }
  });

  it("counts token copies of creatures, not of an enchanted permanent", () => {
    for (const name of ["Helm of the Host", "Kiki-Jiki, Mirror Breaker", "Miirym, Sentinel Wyrm"]) {
      expect(tokenRate(game.registry, def(name), 3), name).toBeGreaterThan(0);
    }
    expect(tokenRate(game.registry, def("Mechanized Production"), 3)).toBe(0);
  });
});
