/**
 * "This creature can't be destroyed by lethal damage unless lethal damage
 * dealt by a single source is marked on it" (Ogre Enforcer —
 * `StaticAbility.lethalDamageFromOneSource`): the lethal-damage check (rule
 * 704.5g) reads the damage marked source by source
 * (`GameObject.damageMarkedBy`); sources don't add up (the ruling).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, attack, cast, lands, nextTurn, ref, spawn, table, toHand, toStep, zone } from "./harness.js";

const damage = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;

const bolt = (game: Game, at: ObjectId): void => {
  lands(game, "Mountain", 1);
  cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(at)] });
};

describe("Ogre Enforcer", () => {
  it("survives lethal damage from two sources together", () => {
    const { game } = table();
    const ogre = spawn(game, "Ogre Enforcer", B);
    bolt(game, ogre);
    bolt(game, ogre);
    expect(damage(game, ogre)).toBe(6);
    expect(zone(game, ogre)).toBe("battlefield");
  });

  it("is destroyed once one source's damage alone is lethal", () => {
    const { game } = table();
    const ogre = spawn(game, "Ogre Enforcer", B);
    bolt(game, ogre);
    expect(zone(game, ogre)).toBe("battlefield");
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Flame Slash"), { targets: [ref(ogre)] });
    expect(zone(game, ogre)).toBe("graveyard");
  });

  it("adds up one source's damage dealt twice (double strike)", () => {
    const { game, a, b } = table();
    const crusader = spawn(game, "Mirran Crusader", A);
    const ogre = spawn(game, "Ogre Enforcer", B);
    nextTurn(game);
    nextTurn(game);
    b.declareBlockersFn = () => [{ blocker: ogre, attacker: crusader }];
    attack(game, a, [crusader]);
    expect(zone(game, ogre)).toBe("graveyard");
  });

  it("reads a token stack's damage token by token", () => {
    const { game } = table();
    const ogre = spawn(game, "Ogre Enforcer", B);
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 4 }, []);
    const goblins = (): ObjectId[] =>
      game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].cardName === "Goblin Token");
    expect(goblins().reduce((n, id) => n + (game.state.objects[id].stackCount ?? 1), 0)).toBe(4);
    const eachDeals = (amount: number): void =>
      game.debugApplyEffect(
        A,
        { kind: "each-deals-damage", filter: { type: "creature", controlledBy: "you" }, amount, to: 0 },
        [ref(ogre)],
      );
    // Four sources of 1: lethal in all, from none alone.
    eachDeals(1);
    // (A debug effect runs no state-based check: move on a step for one.)
    toStep(game, "postcombat-main");
    expect(damage(game, ogre)).toBe(4);
    expect(game.state.objects[ogre].damageMarkedBy?.map((m) => m.amount)).toEqual([1, 1, 1, 1]);
    expect(zone(game, ogre)).toBe("battlefield");
    // The tokens stay apart while their damage is read source by source.
    expect(goblins()).toHaveLength(4);
    // Each token again for 3: now one source's damage is lethal by itself.
    eachDeals(3);
    toStep(game, "end");
    expect(zone(game, ogre)).toBe("graveyard");
  });

  it("is still put into the graveyard at 0 toughness, undamaged", () => {
    const { game } = table();
    const ogre = spawn(game, "Ogre Enforcer", B);
    game.debugApplyEffect(
      A,
      { kind: "modify-pt", target: 0, power: -4, toughness: -4, duration: "end-of-turn" },
      [ref(ogre)],
    );
    nextTurn(game);
    expect(zone(game, ogre)).toBe("graveyard");
  });
});
