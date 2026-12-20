import { describe, expect, it } from "vitest";

import { asAttacker, combatCreatures, damageThrough } from "../bot/combat-math.js";
import { A, B, registryOf, spawn, table } from "./harness.js";

// A creature's own "whenever this attacks, it gets +N/+0" is power it attacks
// with (`attackBonus`, `asAttacker`). Read as it stands, Jumbo Cactuar (1/7,
// +9999/+0 as it attacks) was one power to the swing back and to every count
// of an attack (2026-12-20).

describe("power a creature's own attack trigger gives it", () => {
  it("is on the creature as an attacker, and not as it stands", () => {
    const { game } = table();
    const cactuar = spawn(game, "Jumbo Cactuar", B);
    const [unit] = combatCreatures(game.state, registryOf(game), B, false).filter((c) => c.id === cactuar);
    expect(unit.damage).toBe(1);
    expect(unit.attackBonus).toBe(9999);
    expect(asAttacker(unit).damage).toBe(10000);
  });

  it("is what gets through an empty board, and a creature without one is unchanged", () => {
    const { game } = table();
    spawn(game, "Jumbo Cactuar", B);
    spawn(game, "Grizzly Bears", B);
    const attackers = combatCreatures(game.state, registryOf(game), B, false);
    expect(damageThrough(attackers, []).damage).toBe(10002);
    const bears = attackers.find((c) => c.attackBonus === undefined)!;
    expect(asAttacker(bears)).toBe(bears);
  });

  it("isn't counted again once the creature is attacking", () => {
    const { game } = table();
    const cactuar = spawn(game, "Jumbo Cactuar");
    game.state.objects[cactuar].attacking = B;
    const [unit] = combatCreatures(game.state, registryOf(game), A, false).filter((c) => c.id === cactuar);
    expect(unit.attackBonus).toBeUndefined();
  });
});
