/**
 * What `bot:commanders` makes of its games (`scripts/commander-strength-fit.mjs`):
 * on games made up from strengths that are known, the additions it reads are
 * those, within the errors it gives.
 */

import { describe, expect, it } from "vitest";

// @ts-expect-error a plain script, without types
import { fitOrder, winShare } from "../../scripts/commander-strength-fit.mjs";

/** Games of `strengths` (each deck's own, and what its commander adds), in Plackett-Luce's order. */
function madeUp(strengths: readonly (readonly [number, number])[], games: number) {
  let seed = 11;
  const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return Array.from({ length: games }, () => {
    const decks: number[] = [];
    while (decks.length < 4) {
      const d = Math.floor(roll() * strengths.length);
      if (!decks.includes(d)) decks.push(d);
    }
    const on = decks.map(() => (roll() < 0.6 ? 1 : 0));
    const left = [0, 1, 2, 3];
    const out = [0, 0, 0, 0];
    let win = -1;
    for (let place = 0; place < 4; place += 1) {
      const weights = left.map((seat) => Math.exp(strengths[decks[seat]!]![0] + on[seat]! * strengths[decks[seat]!]![1]));
      let at = roll() * weights.reduce((sum, w) => sum + w, 0);
      let k = 0;
      while (k < left.length - 1 && (at -= weights[k]!) > 0) k += 1;
      const [seat] = left.splice(k, 1);
      if (place === 0) win = seat!;
      else out[seat!] = 40 - 5 * place;
    }
    return { decks, on, win, out };
  });
}

describe("what a commander adds to its deck, from who finished ahead of whom", () => {
  it("is found with the errors it says", () => {
    // A commander carrying a pile, a pile that needs none, a dead one, and the field.
    const strengths: (readonly [number, number])[] = [[-0.8, 1.2], [0.6, 0], [0, -0.5], ...Array.from({ length: 9 }, () => [0, 0.3] as const)];
    const fit = fitOrder(madeUp(strengths, 1500), strengths.length);
    strengths.forEach(([deck, adds], d) => {
      expect(Math.abs(fit.theta[d]! - deck)).toBeLessThan(0.45);
      expect(Math.abs(fit.theta[strengths.length + d]! - adds)).toBeLessThan(0.55);
    });
    const share = (d: number): { readonly off: number; readonly adds: number; readonly addsError: number } => winShare(fit, d);
    const [carried, itself, dead] = [share(0), share(1), share(2)];
    expect(carried.adds).toBeGreaterThan(carried.addsError);
    expect(Math.abs(itself.adds)).toBeLessThan(2 * itself.addsError);
    expect(dead.adds).toBeLessThan(0);
    expect(carried.addsError).toBeGreaterThan(0.03);
    expect(carried.addsError).toBeLessThan(0.09);
    expect(itself.off).toBeGreaterThan(carried.off);
  });
});
