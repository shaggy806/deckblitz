import { describe, expect, it } from "vitest";

import { EvalBotController } from "../bot/eval-bot.js";
import { DEFAULT_WEIGHTS } from "../bot/evaluate.js";
import { BOT_SCENARIOS, TRAINING_SCENARIOS, type BotScenario } from "../bot/scenarios.js";
import { createDefaultRegistry } from "../cards.js";
import { HeuristicBotController } from "../controller.js";
import type { PlayerId } from "../primitives.js";

// Sarkhan, Soul Aflame's "you may have Sarkhan become a copy of it until end
// of turn", answered without a search: v1's answer, which is also v2's when
// its search runs out of time. It declined every time (a live game,
// 2026-11-19: Sarkhan stayed a 2/4 beside Terror of the Peaks).
const registry = createDefaultRegistry();
const scenario = (name: string): BotScenario => {
  const found = [...BOT_SCENARIOS, ...TRAINING_SCENARIOS].find((s) => s.name === name);
  if (found === undefined) throw new Error(`no scenario "${name}"`);
  return found;
};
const v1 = (player: PlayerId) => new HeuristicBotController(player, registry);
const outOfTime = (player: PlayerId) => new EvalBotController(player, registry, { timeBudgetMs: 1 });

describe("Sarkhan, Soul Aflame's copy, answered without a search", () => {
  it("v1 copies the Dragon he can attack as", () => {
    const result = scenario("has Sarkhan, Soul Aflame become the Dragon it can attack as").run(DEFAULT_WEIGHTS, registry, v1);
    expect(result.passed, result.detail).toBe(true);
  });

  it("v2 out of time copies it too", () => {
    const result = scenario("has Sarkhan, Soul Aflame become the Dragon it can attack as").run(DEFAULT_WEIGHTS, registry, outOfTime);
    expect(result.passed, result.detail).toBe(true);
  });

  it("v1 stays Sarkhan while a Dragon in hand takes his discount", () => {
    const result = scenario("keeps Sarkhan, Soul Aflame himself while his discount casts another Dragon").run(
      DEFAULT_WEIGHTS,
      registry,
      v1,
    );
    expect(result.passed, result.detail).toBe(true);
  });
});
