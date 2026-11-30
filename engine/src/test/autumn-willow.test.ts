/**
 * Autumn Willow: "{G}: Until end of turn, Autumn Willow can be the target of
 * spells and abilities controlled by target player as though it didn't have
 * shroud" — `player-effect` `targetsDespiteShroud` (rule 702.18), the target
 * player's, over the permanent as it is now (rule 400.7).
 */
import { describe, expect, it } from "vitest";

import { computeCharacteristics } from "../characteristics.js";
import { A, B, activate, cast, lands, nextTurn, ref, registryOf, spawn, table, toHand } from "./harness.js";

describe("Autumn Willow", () => {
  it("can't be targeted, even by its controller, until a player is named", () => {
    const { game } = table();
    const willow = spawn(game, "Autumn Willow");
    lands(game, "Forest", 3);
    expect(() => cast(game, toHand(game, "Giant Growth"), { targets: [ref(willow)] })).toThrow();
    activate(game, willow, 0, { targets: [ref(A)] });
    cast(game, toHand(game, "Giant Growth"), { targets: [ref(willow)] });
    expect(computeCharacteristics(game.state, registryOf(game), willow).power).toBe(7);
  });

  it("only the named player may target it", () => {
    const { game } = table();
    const willow = spawn(game, "Autumn Willow");
    lands(game, "Forest", 3);
    activate(game, willow, 0, { targets: [ref(B)] });
    expect(() => cast(game, toHand(game, "Giant Growth"), { targets: [ref(willow)] })).toThrow();
  });

  it("lasts until end of turn", () => {
    const { game } = table();
    const willow = spawn(game, "Autumn Willow");
    lands(game, "Forest", 3);
    activate(game, willow, 0, { targets: [ref(A)] });
    nextTurn(game);
    nextTurn(game);
    expect(() => cast(game, toHand(game, "Giant Growth"), { targets: [ref(willow)] })).toThrow();
  });

  it("the board says who may target it: a lasting effect on the named player's panel", () => {
    const { game } = table();
    const willow = spawn(game, "Autumn Willow");
    lands(game, "Forest", 1);
    activate(game, willow, 0, { targets: [ref(B)] });
    const listed = (game.viewFor(A).lastingEffects ?? []).filter((e) => e.source === "Autumn Willow");
    expect(listed).toEqual([expect.objectContaining({ player: B, ends: "end-of-turn" })]);
    expect(listed[0]?.text).toContain("as though it didn't have shroud");
  });
});
