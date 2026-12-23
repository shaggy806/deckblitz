// Run the opponent-independent scenarios (`src/bot/scenarios.ts`) against a
// weight vector, and exit non-zero if any fails.
//
//   npm run bot:scenarios -w engine
//   npm run bot:scenarios -w engine -- --weights-file data/fitted.json
//   npm run bot:scenarios -w engine -- --champion aggressive
//   npm run bot:scenarios -w engine -- --weights '{"life":4}'
//   npm run bot:scenarios -w engine -- --budget 1000    # on the live rooms' clock
//   npm run bot:scenarios -w engine -- --options '{"sharedPlan":true}'
//
// `--budget MS` gives the bot a wall-clock budget (`timeBudgetMs`), as a live
// room does: the gate should pass the same there, the scenarios' boards being
// small enough that the clock never bites. Not the default: a clocked search
// isn't reproducible (`--budget work:1000`, the engine's own work, is:
// `bot-clock.mjs`). `--options JSON` gates `EvalBotController` options before
// they become defaults.
//
// This is the gate a candidate vector has to pass before it ships, and the one
// measurement that can't be gamed by exploiting whatever the benchmark
// opponents happen to be bad at. A fitted vector that benches beautifully and
// fails a scenario is rejected.

import { readFileSync } from "node:fs";

import {
  BOT_SCENARIOS,
  DEFAULT_WEIGHTS,
  EvalBotController,
  TRAINING_SCENARIOS,
  championById,
  createDefaultRegistry,
  runScenarios,
} from "../dist/index.js";
import * as E from "../dist/index.js";
import { clockOf } from "./bot-clock.mjs";
import { loadCaptureScenarios, loadResolvedCaptureScenarios } from "./captures.mjs";
import { progress } from "./progress.mjs";
import { seatBot } from "./combo-table.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

const champion = flag("champion", null);
const weightsFile = flag("weights-file", null);
const base = champion !== null ? championById(champion).weights : DEFAULT_WEIGHTS;
const fromFile = weightsFile !== null ? JSON.parse(readFileSync(weightsFile, "utf8")) : {};
const weights = { ...base, ...fromFile, ...JSON.parse(flag("weights", "{}")) };
for (const key of Object.keys(weights)) {
  if (!(key in DEFAULT_WEIGHTS)) throw new Error(`unknown weight "${key}"`);
}

const label = champion ?? weightsFile ?? "current defaults";
// The suite asserts what the bot *does*, never how it decided, so the same
// positions would gate any other search — a new one earns the same
// correctness bar as the one it replaces.
const budget = flag("budget", null);
const clock = budget === null ? {} : clockOf(E, budget);
const options = JSON.parse(flag("options", "{}"));
const makeBot = (player, registry, w) => seatBot({ EvalBotController }, player, registry, { weights: w, ...clock, ...options });
console.log(`scenarios: ${label}${budget === null ? "" : `, at ${budget} ms a decision`}`);

const registry = createDefaultRegistry();
// Resolved captures (`captures/resolved/`, git-ignored) gate beside the
// hand-built ones: a blunder fixed once must stay fixed.
const gated = [...BOT_SCENARIOS, ...loadResolvedCaptureScenarios()];
// Training scenarios are right answers the shipped weights may still get
// wrong — reported, never gated on (`src/bot/scenarios.ts`, "Two kinds").
// Positions captured from live games join them (`captures/`, git-ignored).
const trained = [...TRAINING_SCENARIOS, ...loadCaptureScenarios()];
// One at a time, for the job-progress mod's bar (progress.mjs): a scenario a
// unit, a gate scenario that fails counted failed.
const bar = progress("bot:scenarios", gated.length + trained.length);
const each = (scenarios, gates) =>
  scenarios.map((scenario) => {
    const [report] = runScenarios(weights, registry, makeBot, [scenario]);
    bar.tick({ failed: gates && !report.passed });
    return report;
  });
const reports = each(gated, true);
const training = each(trained, false);
bar.finish();
const width = Math.max(...[...reports, ...training].map((r) => r.name.length));
for (const r of reports) {
  console.log(`  ${r.passed ? "PASS" : "FAIL"}  ${r.name.padEnd(width)} ${r.passed ? "" : `(${r.detail})`}`);
  if (!r.passed) console.log(`        rule: ${r.rule}`);
}

const failed = reports.filter((r) => !r.passed);
console.log(`${reports.length - failed.length}/${reports.length} passed`);
console.log("training (not gated):");
for (const r of training) {
  console.log(`  ${r.passed ? "right" : "wrong"} ${r.name.padEnd(width)} ${r.passed ? "" : `(${r.detail})`}`);
}
console.log(`${training.filter((r) => r.passed).length}/${training.length} right`);
process.exit(failed.length > 0 ? 1 : 0);
