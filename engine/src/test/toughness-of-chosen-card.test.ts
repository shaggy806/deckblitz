/**
 * Talara's Bane: "Target opponent reveals their hand. You choose a green or
 * white creature card from it. You gain life equal to that creature card's
 * toughness, then that player discards that card." — `discard-chosen`
 * `destination: "stay"`, `{ toughnessOf: { thisWay: "chosen" } }` read while
 * the card is in the hand, then `discard-card` of the chosen card.
 */

import { describe, expect, it } from "vitest";

import { A, B, cast, graveyard, hand, lands, life, ref, table, toHand } from "./harness.js";

describe("Talara's Bane", () => {
  it("gains life equal to the chosen card's toughness, then Bob discards it", () => {
    const { game } = table();
    const wurm = toHand(game, "Craw Wurm", B); // green 6/4
    const bolt = toHand(game, "Lightning Bolt", B);
    const knight = toHand(game, "Savannah Lions", B); // white 2/1
    lands(game, "Swamp", 2);
    const before = life(game, A);
    cast(game, toHand(game, "Talara's Bane"), { targets: [ref(B)], settle: false });
    game.advanceUntil((s) => s.awaiting !== null);
    const awaiting = game.state.awaiting;
    if (awaiting?.kind !== "choose-from-zone") throw new Error(`expected a zone choice, not ${awaiting?.kind}`);
    expect(awaiting.player).toBe(A);
    expect([...awaiting.eligible].sort()).toEqual([wurm, knight].sort());
    game.dispatch({ type: "choose-from-zone", player: A, chosen: [wurm] });
    expect(life(game, A)).toBe(before + 4);
    expect(graveyard(game, B)).toContain(wurm);
    expect(hand(game, B)).toEqual(expect.arrayContaining([bolt, knight]));
    expect(game.state.eventLog.some((e) => e.type === "cards-discarded" && e.player === B && e.objects.includes(wurm))).toBe(true);
  });

  it("with no green or white creature card, nothing is gained or discarded", () => {
    const { game } = table();
    const bolt = toHand(game, "Lightning Bolt", B);
    const goblin = toHand(game, "Raging Goblin", B);
    lands(game, "Swamp", 2);
    const before = life(game, A);
    cast(game, toHand(game, "Talara's Bane"), { targets: [ref(B)] });
    expect(game.state.awaiting).toBeNull();
    expect(life(game, A)).toBe(before);
    expect(hand(game, B)).toEqual(expect.arrayContaining([bolt, goblin]));
  });
});
