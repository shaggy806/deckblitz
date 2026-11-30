/**
 * "Order my own triggers: when it matters" (rule 603.3b; `trigger-order.ts`'s
 * `triggerOrderConflict`): a player with it set is asked only where the
 * engine's own order can't settle it. The board is the user's kept game
 * BWGSE (2026-11-28): Avengers Quinjet attacks beside Kindred Discovery
 * naming Hero, with Iron Man, Armored Avenger in hand. The engine draws
 * first, for more to choose from; Iron Man put in first would see the draw.
 */

import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import type { TriggerOrderSetting } from "../trigger-order.js";
import { A, attack, cast, lands, pickFromZone, pickModes, ref, spawn, table, toHand } from "./harness.js";

const crewed = (game: Game, id: ObjectId): void =>
  game.debugApplyEffect(A, { kind: "become", target: 0, addTypes: ["artifact", "creature"], duration: "end-of-turn" }, [
    ref(id),
  ]);

/** The attack, with `inHand` in alice's hand; what she was asked, if anything. */
const quinjetAttacks = (setting: TriggerOrderSetting, inHand: string, quinjetPriority = 0) => {
  const { game, a } = table();
  a.chooseCreatureTypeFn = (_view, _source, options) => (options.includes("Hero") ? "Hero" : options[0]);
  lands(game, "Island", 5);
  cast(game, toHand(game, "Kindred Discovery"));
  // A Hero attacking beside it makes Kindred Discovery's draw (Daredevil in the game).
  const hero = spawn(game, "Amateur Hero");
  const jet = game.debugSpawn("Avengers Quinjet", A, "battlefield", { summoningSick: false });
  crewed(game, jet);
  const card = toHand(game, inHand);
  game.setOrdersOwnTriggers(A, setting);
  game.setPermanentPreference(A, jet, { resolutionPriority: quinjetPriority });
  const asked: { names: string[]; why: string | undefined }[] = [];
  a.orderTriggersFn = (_view, triggers) => {
    const awaiting = game.state.awaiting;
    asked.push({
      names: triggers.map((t) => t.cardName),
      why: awaiting?.kind === "order-triggers" ? awaiting.why : undefined,
    });
    // Quinjet's put first, as the user wanted.
    const jetAt = triggers.findIndex((t) => t.cardName === "Avengers Quinjet");
    const rest = triggers.map((_, i) => i).filter((i) => i !== jetAt);
    return jetAt < 0 ? rest : [jetAt, ...rest];
  };
  pickModes(a, 0);
  pickFromZone(a, card);
  attack(game, a, [jet, hero]);
  return { game, asked, card };
};

describe("ordering your triggers only when it matters", () => {
  it("asks when a creature you could put from your hand triggers on the other trigger's draw", () => {
    const { game, asked, card } = quinjetAttacks("when-it-matters", "Iron Man, Armored Avenger");
    expect(asked).toHaveLength(1);
    expect(asked[0].names).toContain("Kindred Discovery");
    expect(asked[0].why).toMatch(/Iron Man, Armored Avenger in your hand triggers on a draw/);
    // Put first, Iron Man was there for the attack's draw as well as its own.
    expect(game.state.objects[card].zone).toBe("battlefield");
  });

  it("doesn't ask when the player's resolution priority already orders the two", () => {
    expect(quinjetAttacks("when-it-matters", "Iron Man, Armored Avenger", 1).asked).toHaveLength(0);
  });

  it("doesn't ask when no card it could put cares", () => {
    const { asked, card, game } = quinjetAttacks("when-it-matters", "Amateur Hero");
    expect(asked).toHaveLength(0);
    expect(game.state.objects[card].zone).toBe("battlefield");
  });

  it("asks with no reason when set to always, and never when off", () => {
    const always = quinjetAttacks(true, "Amateur Hero");
    // The attack's batch, and again as Amateur Hero enters beside its own triggers.
    expect(always.asked.length).toBeGreaterThan(0);
    expect(always.asked.every((q) => q.why === undefined)).toBe(true);
    expect(quinjetAttacks(false, "Iron Man, Armored Avenger").asked).toHaveLength(0);
  });
});
