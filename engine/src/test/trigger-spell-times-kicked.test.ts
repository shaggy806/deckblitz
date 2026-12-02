/**
 * `{ timesKicked: "trigger-spell" }`: how many times the spell whose casting
 * fired the ability was kicked (rule 702.33c-d) — Rumbling Aftershocks.
 */
import { describe, expect, it } from "vitest";
import { A, B, cast, lands, life, pickModes, pickTargets, ref, spawn, table, toHand } from "./harness.js";

describe("Rumbling Aftershocks", () => {
  it("deals damage equal to a multikicker spell's kick count", () => {
    const { game, a } = table();
    lands(game, "Forest", 4);
    spawn(game, "Rumbling Aftershocks", A);
    pickTargets(a, B);
    pickModes(a, 0);
    cast(game, toHand(game, "Everflowing Chalice"), { kicked: true, kickCount: 2 });
    expect(life(game, B)).toBe(18);
  });

  it("deals 1 for a spell kicked once with a plain kicker", () => {
    const { game, a } = table();
    lands(game, "Mountain", 5);
    spawn(game, "Rumbling Aftershocks", A);
    const bolt = toHand(game, "Burst Lightning");
    pickTargets(a, B);
    pickModes(a, 0);
    cast(game, bolt, { kicked: true, targets: [ref(B)] });
    // Burst Lightning's kicked 4, and 1 from the Aftershocks.
    expect(life(game, B)).toBe(15);
  });

  it("doesn't trigger for an unkicked spell, and the damage is optional", () => {
    const { game, a } = table();
    lands(game, "Forest", 4);
    spawn(game, "Rumbling Aftershocks", A);
    cast(game, toHand(game, "Everflowing Chalice"));
    expect(life(game, B)).toBe(20);
    pickTargets(a, B);
    pickModes(a);
    cast(game, toHand(game, "Everflowing Chalice"), { kicked: true, kickCount: 1 });
    expect(life(game, B)).toBe(20);
  });
});
