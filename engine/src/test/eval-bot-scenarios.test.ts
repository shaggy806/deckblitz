import { describe, expect, it } from "vitest";

import { BOT_SCENARIOS, runScenarios } from "../bot/scenarios.js";
import { DEFAULT_WEIGHTS, normalizeWeights } from "../bot/evaluate.js";
import type { EvalWeights } from "../bot/evaluate.js";
import { FEATURE_KEYS } from "../bot/features.js";
import { createDefaultRegistry } from "../cards.js";

const registry = createDefaultRegistry();

// The positions in `bot/scenarios.ts` are the one measurement of the bot that
// doesn't depend on an opponent, which is what makes them the gate on a change
// of weights: a vector can win more by exploiting what its opponents are bad
// at, and no win rate will ever say so.
describe("bot scenarios", () => {
  const reports = runScenarios(DEFAULT_WEIGHTS, registry);

  for (const report of reports) {
    it(`${report.name}: ${report.rule}`, () => {
      expect(report.passed, report.detail).toBe(true);
    });
  }

  it("covers every scenario in the suite", () => {
    expect(reports).toHaveLength(BOT_SCENARIOS.length);
  });
});

describe("the land-drop invariant", () => {
  // A land in hand must never be worth more than a land on the battlefield.
  // Three of the first four hand-set vectors had `extraLands` *exactly* equal to
  // `hand`, which scores a land drop past the cap at zero — and since the
  // priority search scores passing first and skips ties, an exactly-even land
  // drop is declined. They only played lands at all because a basic land
  // happens to add `untappedMana` too, which is luck rather than design.
  it("raises both land terms above `hand`, whatever vector it is given", () => {
    const broken: EvalWeights = { ...DEFAULT_WEIGHTS, hand: 4, lands: 1, extraLands: 0 };
    const fixed = normalizeWeights(broken);
    expect(fixed.lands).toBeGreaterThan(fixed.hand);
    expect(fixed.extraLands).toBeGreaterThan(fixed.hand);
    // Exactly even isn't enough either.
    const tied = normalizeWeights({ ...DEFAULT_WEIGHTS, hand: 2, lands: 3, extraLands: 2 });
    expect(tied.extraLands).toBeGreaterThan(tied.hand);
  });

  it("leaves a vector that already satisfies it untouched", () => {
    expect(normalizeWeights(DEFAULT_WEIGHTS)).toBe(DEFAULT_WEIGHTS);
  });

  it("plays a land rather than passing even under a vector that scores it at zero", () => {
    // The end-to-end version: a vector where a land drop is worth exactly
    // nothing must still make the drop, because the search no longer weighs a
    // land against passing at all.
    const flat: EvalWeights = { ...DEFAULT_WEIGHTS, hand: 2, lands: 2, extraLands: 2 };
    // Only the land-drop scenarios: run under `flat`, the whole suite took 23 s
    // of this test's 30 on a busy machine, and timed out there (2026-11-17).
    const landDrops = BOT_SCENARIOS.filter((scenario) => scenario.name.startsWith("plays a land"));
    const [report] = runScenarios(flat, registry, undefined, landDrops);
    expect(report.passed, report.detail).toBe(true);
  });
});

describe("features", () => {
  it("name every linear term in EvalWeights, and only those", () => {
    // `landCap` is a threshold inside a feature, `opponent`/`otherOpponents`
    // are how a table is aggregated, `trade` how much of an answer paid for
    // with a permanent counts there and `eliminations` what an empty seat in
    // it is worth, and the two crackback knobs belong to the attack builder —
    // none is a per-player coefficient.
    const notFeatures = [
      "landCap",
      "opponent",
      "otherOpponents",
      "trade",
      "opposingCommander",
      "opposingTokenEngines",
      "eliminations",
      "crackbackParanoia",
      "crackbackMargin",
      "crackbackGrowth",
      "crackbackKillShot",
    ];
    expect([...FEATURE_KEYS].sort()).toEqual(
      Object.keys(DEFAULT_WEIGHTS)
        .filter((k) => !notFeatures.includes(k))
        .sort(),
    );
  });
});
