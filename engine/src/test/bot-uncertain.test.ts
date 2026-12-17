// A move left to chance is worth the mean of several deals (`bot/uncertain.ts`).
import { describe, expect, it } from "vitest";

import { leftToChance, meanOf } from "../bot/uncertain.js";
import { createDefaultRegistry } from "../cards.js";

const registry = createDefaultRegistry();
const enters = (name: string) => registry.get(name).triggered.map((t) => t.effect);

describe("left to chance", () => {
  it("is our own library's order, a die or a coin", () => {
    for (const name of ["Ureni of the Unwritten", "Famished Worldsire", "Bloodbraid Elf"]) {
      expect(leftToChance(enters(name)), name).toBe(true);
    }
    expect(leftToChance(registry.get("Squee's Revenge").effect)).toBe(true);
  });
  it("isn't a card for the hand, a search or a plain draw", () => {
    for (const name of ["Impulse", "Divination", "Demonic Tutor"]) {
      expect(leftToChance(registry.get(name).effect), name).toBe(false);
    }
  });
});

describe("the mean of the deals", () => {
  it("counts a hit the median misses", () => {
    const read = meanOf([10, 10, 10, 25, 25]);
    expect(read.mean).toBe(16);
    // The deal played on from, and what it is short by, come to the mean.
    expect([10, 10, 10, 25, 25][read.nearest]! + read.luck).toBe(16);
  });
  it("doesn't let one deal decide: a win or a death is held to a bound", () => {
    expect(meanOf([0, 0, 0, 0, 1e6]).mean).toBe(8);
    expect(meanOf([0, 0, 0, 0, -Infinity]).mean).toBe(-8);
  });
  it("is the loss or the win where most deals come to it", () => {
    expect(meanOf([-Infinity, -Infinity, -Infinity, 5, 5]).mean).toBe(-Infinity);
    expect(meanOf([1e6, 1e6, 1e6, 0, 0], (i) => i < 3)).toMatchObject({ mean: 1e6, luck: 0 });
  });
  it("never goes on from a deal that ended the game", () => {
    const values = [0, 1, 2, 1e6, 1e6];
    expect(meanOf(values, (i) => i > 2).nearest).toBeLessThan(3);
  });
});
