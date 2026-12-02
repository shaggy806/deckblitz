/**
 * A number read off a player target gone illegal (`forTarget`) can't be
 * determined, and the instruction that needs it doesn't happen (rule 608.2b:
 * "If part of the effect requires information about an illegal target, it
 * fails to determine any such information"). Superior Numbers is the
 * proving card: damage equal to the creatures you control in excess of
 * target opponent's — none at all once that opponent can't be targeted,
 * rather than the whole count against an opponent read as controlling 0.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, cast, lands, ref, settle, spawn, table, toHand } from "./harness.js";

const damage = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;

describe("Superior Numbers", () => {
  it("deals the difference between the creature counts", () => {
    const { game } = table();
    spawn(game, "Grizzly Bears", A);
    spawn(game, "Grizzly Bears", A);
    spawn(game, "Grizzly Bears", A);
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Superior Numbers"), { targets: [ref(wall), ref(B)] });
    // Three creatures against Bob's one.
    expect(damage(game, wall)).toBe(2);
  });

  it("deals nothing when the opponent controls as many", () => {
    const { game } = table();
    const bears = spawn(game, "Grizzly Bears", A);
    spawn(game, "Grizzly Bears", B);
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Superior Numbers"), { targets: [ref(wall), ref(B)] });
    expect(damage(game, wall)).toBe(0);
    expect(damage(game, bears)).toBe(0);
  });

  it("deals nothing with the opponent gone illegal (608.2b), not the whole count", () => {
    const { game } = table();
    spawn(game, "Grizzly Bears", A);
    spawn(game, "Grizzly Bears", A);
    spawn(game, "Grizzly Bears", A);
    const wall = spawn(game, "Wall of Stone", B);
    lands(game, "Forest", 2);
    cast(game, toHand(game, "Superior Numbers"), { targets: [ref(wall), ref(B)], settle: false });
    // Bob gains hexproof with the spell on the stack.
    spawn(game, "Leyline of Sanctity", B);
    settle(game);
    expect(game.state.objects[wall].zone).toBe("battlefield");
    expect(damage(game, wall)).toBe(0);
  });
});
