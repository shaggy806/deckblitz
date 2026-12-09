/**
 * "Each opponent may draw up to three cards" (Indentured Djinn, Shah of Naar
 * Isle): every opponent chooses, in turn order, and then the draws happen at
 * once (rule 101.4), so no opponent's draw has happened while a later one is
 * still choosing.
 */
import { describe, expect, it } from "vitest";

import { A, B, C, enter, pickModes, table } from "./harness.js";

describe("Indentured Djinn: each opponent may draw up to three cards", () => {
  it("draws for every opponent only once all have chosen (rule 101.4)", () => {
    const { game, b, c } = table({ players: 3 });
    const hand = (p: typeof B) => game.state.zones.perPlayer[p].hand.length;
    const bobBefore = hand(B);
    const carolBefore = hand(C);
    // Bob: yes, then the first mode, "Draw three cards".
    pickModes(b, 0);
    // Carol: yes, then "Draw a card" — noting Bob's hand as she's asked.
    let bobWhileCarolChose: number | null = null;
    c.chooseModesFn = (_view, _min, _max, texts) => {
      bobWhileCarolChose ??= hand(B);
      return texts?.some((t) => t.startsWith("Draw one card")) ? [2] : [0];
    };
    enter(game, "Indentured Djinn", A);
    expect(bobWhileCarolChose).toBe(bobBefore);
    expect(hand(B)).toBe(bobBefore + 3);
    expect(hand(C)).toBe(carolBefore + 1);
  });
});
