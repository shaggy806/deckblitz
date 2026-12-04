/**
 * Rule 616.1 for lifelink (702.15b): the gain is part of the damage event, so
 * its replacements are ordered by the player gaining before any of the damage
 * is dealt (`Game.lifelinkOrderAsked`), in combat and from an effect alike.
 * Leyline of Hope (+1) and Rhox Faithmender (twice) on a gain of 2: 6 with
 * the Leyline first, 5 with the Faithmender first.
 */

import { describe, expect, it } from "vitest";

import type { ReplacementOrderOffer, ScriptedController } from "../controller.js";
import { A, B, attack, cast, lands, life, ref, spawn, table, toHand } from "./harness.js";

function answering(seat: ScriptedController, pick: string): ReplacementOrderOffer[] {
  const asked: ReplacementOrderOffer[] = [];
  seat.chooseReplacementOrderFn = (_view, offer) => {
    asked.push(offer);
    return Math.max(0, offer.options.findIndex((o) => o.name === pick));
  };
  return asked;
}

describe("lifelink's gain: the player gaining orders its replacements", () => {
  function board() {
    const t = table();
    spawn(t.game, "Leyline of Hope");
    spawn(t.game, "Rhox Faithmender");
    const hawk = spawn(t.game, "Vampire Nighthawk");
    return { ...t, hawk };
  }

  it("is asked in combat, and can take the order that gains less", () => {
    const { game, a, hawk } = board();
    const before = life(game, A);
    const asked = answering(a, "Rhox Faithmender");
    attack(game, a, [hawk]);
    expect(asked).toHaveLength(1);
    expect(asked[0].options.map((o) => o.name).sort()).toEqual(["Leyline of Hope", "Rhox Faithmender"]);
    expect(life(game, A)).toBe(before + 5);
  });

  it("left alone, the answer is the most life", () => {
    const { game, a, hawk } = board();
    const before = life(game, A);
    a.chooseReplacementOrderFn = (_view, offer) => offer.best;
    attack(game, a, [hawk]);
    expect(life(game, A)).toBe(before + 6);
  });

  it("is asked for an effect's damage too", () => {
    const { game, a, hawk } = board();
    const before = life(game, A);
    const asked = answering(a, "Rhox Faithmender");
    // Prey Upon: the Nighthawk fights Bob's Grizzly Bears.
    lands(game, "Forest", 1);
    const bears = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Prey Upon"), { targets: [ref(hawk), ref(bears)] });
    expect(asked).toHaveLength(1);
    expect(life(game, A)).toBe(before + 5);
  });
});
