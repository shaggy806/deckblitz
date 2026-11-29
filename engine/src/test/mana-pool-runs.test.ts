/**
 * A pool's run of identical mana (`ManaUnit.count`): a big add at once is one
 * entry standing for every unit in it, a representation only. A Krenko, Mob
 * Boss loop under Mana Echoes (bot:watch seed 100, turn 26, 2026-11-29) added
 * a thousand {C} a trigger, and a pool of 750,000 single units made every
 * payment plan and every copy of the state read each one: a turn took hours.
 * Here the runs are made, spent, added to, doubled and lost, and every read
 * counts each unit in them.
 */
import { describe, expect, it } from "vitest";

import { unspentManaOf } from "../characteristics.js";
import type { Game } from "../game.js";
import { MANA_RUN_MIN, poolSize } from "../mana.js";
import type { ObjectId } from "../primitives.js";
import { A, activate, cast, spawn, table, toHand, toStep, zone } from "./harness.js";

const pool = (game: Game) => game.state.players[A].manaPool;

/** A Gaea's Cradle beside `creatures` Grizzly Bears: a tap makes that many {G} at once. */
function cradle(game: Game, creatures: number): ObjectId {
  for (let i = 0; i < creatures; i += 1) spawn(game, "Grizzly Bears", A);
  return spawn(game, "Gaea's Cradle", A);
}

describe("a run of identical mana in the pool", () => {
  it("a big add at once is one entry, counted as every unit in it", () => {
    const { game } = table();
    const land = cradle(game, 40);
    activate(game, land, 0, { settle: false });
    expect(pool(game)).toHaveLength(1);
    expect(pool(game)[0]).toMatchObject({ type: "G", count: 40 });
    expect(poolSize(pool(game))).toBe(40);
    expect(poolSize(pool(game), "G")).toBe(40);
    expect(poolSize(pool(game), "R")).toBe(0);
    expect(unspentManaOf(game.state, A, "G")).toBe(40);
  });

  it("a small add stays one unit an entry", () => {
    const { game } = table();
    const land = cradle(game, MANA_RUN_MIN - 1);
    activate(game, land, 0, { settle: false });
    expect(pool(game)).toHaveLength(MANA_RUN_MIN - 1);
    expect(pool(game).every((unit) => unit.count === undefined)).toBe(true);
  });

  it("a spell paid from the run takes its units off it, and the rest stay", () => {
    const { game } = table();
    const land = cradle(game, 40);
    activate(game, land, 0, { settle: false });
    const hoof = toHand(game, "Craterhoof Behemoth"); // {5}{G}{G}{G}
    cast(game, hoof);
    expect(zone(game, hoof)).toBe("battlefield");
    expect(poolSize(pool(game))).toBe(32);
    expect(pool(game)).toHaveLength(1);
  });

  it("an X spell spends exactly X more from the run", () => {
    const { game } = table();
    const land = cradle(game, 40);
    activate(game, land, 0, { settle: false });
    const blast = toHand(game, "Hurricane"); // {X}{G}
    cast(game, blast, { x: 30 });
    expect(poolSize(pool(game))).toBe(9);
  });

  it("more of the same mana is added onto the run, in one entry", () => {
    const { game } = table();
    const land = cradle(game, 40);
    activate(game, land, 0, { settle: false });
    game.state.objects[land].tapped = false;
    activate(game, land, 0, { settle: false });
    expect(pool(game)).toHaveLength(1);
    expect(poolSize(pool(game))).toBe(80);
  });

  it("a tap doubler doubles each unit of a run (Mana Reflection)", () => {
    const { game } = table();
    spawn(game, "Mana Reflection", A);
    const land = cradle(game, 40);
    activate(game, land, 0, { settle: false });
    expect(poolSize(pool(game), "G")).toBe(80);
  });

  it("the run empties as the step ends, every unit of it", () => {
    const { game } = table();
    const land = cradle(game, 40);
    activate(game, land, 0, { settle: false });
    toStep(game, "begin-combat");
    expect(poolSize(pool(game))).toBe(0);
  });
});
