/**
 * Voyager Drake: "up to X target creatures gain flying until end of turn,
 * where X is the number of times this creature was kicked" — the count
 * fixed as the enters trigger is put on the stack (rule 603.3d).
 */

import { describe, expect, it } from "vitest";

import type { TargetSpec } from "../target.js";
import { B, cast, keywords, lands, ref, spawn, table, toHand, zone } from "./harness.js";

const groupMax = (specs: readonly TargetSpec[]): unknown => {
  const spec = specs[specs.length - 1];
  return typeof spec === "object" && spec.kind === "any-number" ? spec.max : undefined;
};

describe("Voyager Drake", () => {
  it("gives up to as many creatures flying as it was kicked, until end of turn", () => {
    const { game, a } = table();
    lands(game, "Island", 6);
    const drake = toHand(game, "Voyager Drake");
    const bears = spawn(game, "Grizzly Bears");
    const giant = spawn(game, "Hill Giant", B);
    const lions = spawn(game, "Savannah Lions");
    let max: unknown;
    a.chooseTargetsFn = (_v, _n, specs) => {
      max = groupMax(specs);
      return [ref(bears), ref(giant)];
    };
    cast(game, drake, { kicked: true, kickCount: 2 });
    expect(zone(game, drake)).toBe("battlefield");
    expect(max).toBe(2);
    expect(keywords(game, bears)).toContain("flying");
    expect(keywords(game, giant)).toContain("flying");
    expect(keywords(game, lions)).not.toContain("flying");
  });

  it("targets nothing when it wasn't kicked", () => {
    const { game, a } = table();
    lands(game, "Island", 4);
    const drake = toHand(game, "Voyager Drake");
    const bears = spawn(game, "Grizzly Bears");
    let asked = false;
    let max: unknown;
    a.chooseTargetsFn = (_v, _n, specs) => {
      asked = true;
      max = groupMax(specs);
      return [];
    };
    cast(game, drake);
    expect(zone(game, drake)).toBe("battlefield");
    if (asked) expect(max).toBe(0);
    expect(keywords(game, bears)).not.toContain("flying");
  });
});
