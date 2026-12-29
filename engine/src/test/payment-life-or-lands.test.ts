/**
 * What the automatic payment spends to spare a point of life (`planManaPayment`,
 * `MANA_FOR_A_LIFE`): a source more, never two. Kept game CHU9L-1 turn 32
 * (2026-12-28): Chaos Warp's {2}{R} with Shivan Reef untapped put four lands
 * through Baxter Building, five tapped for a three-mana spell and one mana lost.
 */
import { describe, expect, it } from "vitest";

import { A, B, ref, spawn, table } from "./harness.js";

/** Chaos Warp cast off `lands`: which were tapped, and what it cost in life. */
const cast = (lands: readonly string[], life = 40): { readonly tapped: string[]; readonly lost: number } => {
  const { game } = table({ life: 40 });
  game.state.players[A].life = life;
  const ids = lands.map((name) => spawn(game, name, A));
  const foe = spawn(game, "Grizzly Bears", B);
  const warp = game.debugSpawn("Chaos Warp", A, "hand");
  game.dispatch({ type: "cast-spell", player: A, card: warp, targets: [ref(foe)] });
  return {
    tapped: ids.filter((id) => game.state.objects[id]!.tapped).map((id) => game.state.objects[id]!.cardName),
    lost: life - game.state.players[A].life,
  };
};

const BOARD = ["Shivan Reef", "Forest", "Forest", "Island", "Swamp", "Canopy Vista", "Avengers Tower", "Baxter Building"];

describe("a point of life or lands", () => {
  it("takes the painland's 1 damage rather than tap two lands more", () => {
    const { tapped, lost } = cast(BOARD);
    expect(tapped).toHaveLength(3);
    expect(tapped).toContain("Shivan Reef");
    expect(lost).toBe(1);
  });

  it("taps them at a quarter of the starting life", () => {
    const { tapped, lost } = cast(BOARD, 10);
    expect(tapped).toHaveLength(5);
    expect(lost).toBe(0);
  });

  it("taps one more and keeps the life", () => {
    const { tapped, lost } = cast(["Shivan Reef", "Forest", "Forest", "Izzet Signet"]);
    expect(tapped).toEqual(["Forest", "Forest", "Izzet Signet"]);
    expect(lost).toBe(0);
  });
});
