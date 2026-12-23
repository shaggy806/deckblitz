// One seat of v2 against v1 in the others, parallelised across cores. (Named
// for the weight tuner it also held until 2026-12-23.)
//
// The noise floor is the thing that bites: 30 games is +/-5 wins of pure
// variance, so a 16-14 result is indistinguishable from a coin flip. Resolving
// a 55% win rate from 50% needs several hundred games per configuration —
// hence the worker pool.
//
//   npm run bot:bench -w engine                    # four players
//   npm run bot:bench -w engine -- --games 400
//   npm run bot:bench -w engine -- --players 2     # cheaper, but not the format
//
// Flags: --games N (rounded up to a multiple of --players, so every deck
// seating is played from every seat), --players 2-4, --horizon stack|turn,
// --rollout passive|combat|defensive (see `RolloutPolicy`; default: the bot's own),
// --bot-options JSON (any other `EvalBotOptions`, e.g. '{"rolloutDecisions":true}'),
// --workers N, --timeout SECONDS (per game, default 300), --json PATH,
// --weights JSON (overrides merged onto DEFAULT_WEIGHTS; e.g. --weights
// '{"handManaValue":0}' to ablate one term), --seed-offset N (start after N
// seeds, rounded up to a multiple of --players, so a long bench can be split
// into chunks run separately), --checkpoint PATH (append each game's result to
// PATH as it finishes, and resume from it — rerun the same command after an
// interruption).
//
// A long bench in a container that can be reclaimed mid-run (a cloud session):
//   npm run bot:bench -w engine -- --games 400 --checkpoint bench-4p.ndjson
//
// v1 is a weak opponent with habits of its own, so a better rate against it
// can be better play or only better play against v1. The same bot at an older
// commit is `bot:ab`'s opponent.
//
// "Even" is 1/players, not 50%: at a four-player table the candidate is one
// seat against three, and a bot exactly as strong as its opponents wins a
// quarter of the time. A draw counts as a 1/players share for the same reason.
//
// Games are played under live-room rules — see `tune-bot-worker.mjs`.
// See `docs/plans/smarter-bots.md`.

import os from "node:os";
import { Worker } from "node:worker_threads";

import { progress } from "./progress.mjs";
import { WORKER_LIMITS } from "./worker-limits.mjs";
import { fileURLToPath } from "node:url";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

import { DEFAULT_WEIGHTS } from "../dist/index.js";

const WORKER = fileURLToPath(new URL("./tune-bot-worker.mjs", import.meta.url));

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
// Old notes name flags that went with the tuner (`--opponent gauntlet`): such a
// run stops here, not after an hour against v1.
const KNOWN = ["--games", "--players", "--horizon", "--rollout", "--bot-options", "--workers", "--timeout", "--json", "--weights", "--seed-offset", "--checkpoint"];
for (const a of args)
  if (a.startsWith("--") && !KNOWN.includes(a)) {
    console.error(`Unknown flag ${a}. Flags: ${KNOWN.join(" ")}`);
    process.exit(2);
  }
// **Four by default, because Commander is a four-player game.** Two-player
// benches are cheaper and were the default for most of this project's life,
// which quietly biased every result toward a format nobody plays: a ramp-heavy
// style measured 78.8% at two players and exactly average at four, and v3's
// whole architecture rework came out neutral at two and was never checked at
// four until late. Pass `--players 2` deliberately when a cheap signal is wanted.
const players = Math.min(4, Math.max(2, Number(flag("players", "4"))));
const games = Math.ceil(Number(flag("games", "200")) / players) * players;
const horizon = flag("horizon", "turn");
const rollout = flag("rollout", undefined);
const botOptions = JSON.parse(flag("bot-options", "{}"));
const timeoutMs = Number(flag("timeout", "300")) * 1000;
const jsonOut = flag("json", null);
const workers = Math.max(1, Math.min(Number(flag("workers", String(os.cpus().length - 2))), os.cpus().length));
const even = 1 / players;
// Rounded like `games`, so a chunk keeps every seating block whole
// (`bot-seating.mjs`: one seating per block of `players` seeds).
const seedOffset = Math.ceil(Number(flag("seed-offset", "0")) / players) * players;
const checkpoint = flag("checkpoint", null);
const baseWeights = { ...DEFAULT_WEIGHTS, ...JSON.parse(flag("weights", "{}")) };
for (const key of Object.keys(baseWeights)) {
  if (!(key in DEFAULT_WEIGHTS)) throw new Error(`--weights: unknown weight "${key}"`);
}

/** Games between progress lines — about eight per match whatever its size, so
 * a long run is followed without being drowned. */
const PROGRESS_EVERY = Math.max(10, Math.round(games / 8));

/**
 * Run `count` seeds across the worker pool and resolve the per-game results.
 *
 * A game that overruns `timeoutMs` has its worker killed and replaced, and is
 * recorded as an error: a runaway loop inside one engine tick never yields, so
 * nothing in the worker itself can stop it, and without this one stuck game
 * silently stalls the whole run.
 */
function runMatch(weights, seedOffset, count, { skip, onResult }) {
  // The seeds still to play: `skip` holds the ones a checkpoint already has.
  const seeds = [];
  for (let k = 1; k <= count; k += 1) {
    if (!skip.has(seedOffset + k)) seeds.push(seedOffset + k);
  }
  return new Promise((resolve) => {
    if (seeds.length === 0) {
      resolve([]);
      return;
    }
    const results = [];
    let next = 0;
    const matchStartedAt = Date.now();
    // The job-progress mod's bar for this match (progress.mjs).
    const bar = progress("bot:bench", seeds.length);

    /**
     * A line every `PROGRESS_EVERY` games, because a four-player match is
     * fifteen minutes of total silence otherwise — the pool knows exactly how
     * many games are back, it just never said so, and "is it working or
     * wedged?" was only answerable by watching the process's CPU time.
     *
     * The running win rate is deliberately included: a config that is going to
     * come out badly is usually obvious a third of the way in, and that is
     * worth knowing before spending the other ten minutes.
     */
    const report = () => {
      const done = results.length;
      if (done % PROGRESS_EVERY !== 0 || done === seeds.length) return;
      const secs = (Date.now() - matchStartedAt) / 1000;
      const played = results.filter((r) => r.error === undefined);
      const wins = played.filter((r) => r.outcome === "win").length;
      const eta = (secs / done) * (seeds.length - done);
      console.log(
        `    ${done}/${seeds.length} games, ${pct(wins / Math.max(1, played.length))} so far, ` +
          `${secs.toFixed(0)}s elapsed, ~${eta.toFixed(0)}s left`,
      );
    };

    const spawn = () => {
      const worker = new Worker(WORKER, { resourceLimits: WORKER_LIMITS });
      let timer = null;
      let seed = null;

      const finish = (result) => {
        clearTimeout(timer);
        results.push(result);
        onResult?.(result);
        bar.tick({ failed: result.error !== undefined });
        report();
        if (results.length === seeds.length) {
          bar.finish();
          resolve(results);
        }
      };

      const pump = () => {
        if (next >= seeds.length) {
          worker.terminate();
          return;
        }
        seed = seeds[next];
        next += 1;
        timer = setTimeout(() => {
          worker.removeAllListeners();
          worker.terminate();
          finish({ seed, error: `timed out after ${timeoutMs / 1000}s` });
          spawn();
        }, timeoutMs);
        worker.postMessage({ seed, weights, players, horizon, rollout, botOptions });
      };

      worker.on("message", (result) => {
        finish(result);
        pump();
      });
      worker.on("error", (error) => {
        worker.removeAllListeners();
        finish({ seed, error: `worker crashed: ${error?.message ?? error}` });
        spawn();
      });
      pump();
    };

    for (let i = 0; i < Math.min(workers, seeds.length); i += 1) spawn();
  });
}

/**
 * The games a previous run of this same bench already recorded in `path`, so
 * an interrupted run resumes where it stopped. The first line is the bench's
 * configuration; every line after it is one game's result, appended as it
 * finished. A game that errored (a timeout, a crashed worker) is played again,
 * a line cut short by the process dying mid-write is ignored, and a file
 * written under a different configuration is refused rather than mixed in.
 *
 * The header leaves out `--games` and `--seed-offset` on purpose: the file is
 * a pool of results for one configuration, keyed by seed, so a 200-game bench
 * can be extended to 400 and chunks can share one file. Each run reads only
 * the seeds in its own range.
 */
function loadCheckpoint(path, config) {
  const header = JSON.stringify({ checkpoint: 1, ...config });
  if (!existsSync(path)) {
    writeFileSync(path, `${header}\n`);
    return [];
  }
  const [first, ...lines] = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
  if (first !== header) {
    throw new Error(`--checkpoint ${path} was written by a different bench configuration; use a new file`);
  }
  const bySeed = new Map();
  for (const line of lines) {
    try {
      const result = JSON.parse(line);
      if (result.error === undefined) bySeed.set(result.seed, result);
    } catch {
      // The last line of a run that was killed while writing it.
    }
  }
  return [...bySeed.values()];
}

/** Wilson score interval — unlike the Wald interval it stays honest near 0
 * and 1, and at four players the rates being compared sit near 0.25. */
function wilson(rate, n) {
  if (n === 0) return { low: 0, high: 0 };
  const z = 1.96;
  const denom = 1 + (z * z) / n;
  const centre = (rate + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((rate * (1 - rate)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: centre - half, high: centre + half };
}

function summarise(results) {
  const played = results.filter((r) => r.error === undefined);
  const wins = played.filter((r) => r.outcome === "win").length;
  const losses = played.filter((r) => r.outcome === "loss").length;
  const draws = played.filter((r) => r.outcome === "draw").length;
  const n = played.length;
  const rate = n > 0 ? (wins + draws * even) / n : 0;
  const { low, high } = wilson(rate, n);
  const errors = results.filter((r) => r.error !== undefined);
  return { wins, losses, draws, n, rate, low, high, errors };
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const fmt = (s) =>
  `${s.wins}W-${s.losses}L-${s.draws}D  ${pct(s.rate)} [${pct(s.low)}, ${pct(s.high)}] vs even ${pct(even)}` +
  (s.errors.length > 0 ? `  errors=${s.errors.length}` : "");

function report(results) {
  const played = results.filter((r) => r.error === undefined);
  const byDeck = new Map();
  for (const r of played) {
    const d = byDeck.get(r.candidateDeck) ?? { wins: 0, n: 0 };
    d.n += 1;
    if (r.outcome === "win") d.wins += 1;
    byDeck.set(r.candidateDeck, d);
  }
  console.log("  candidate's deck:");
  for (const [name, d] of [...byDeck].sort()) {
    console.log(`    ${name.padEnd(28)} ${String(d.wins).padStart(4)}/${String(d.n).padEnd(4)} ${pct(d.wins / d.n)}`);
  }
  if (played.length > 0) {
    const mean = (f) => played.reduce((sum, r) => sum + f(r), 0) / played.length;
    const worst = played.reduce((a, r) => (r.maxDecisionMs > a.maxDecisionMs ? r : a));
    const decisions = played.reduce((sum, r) => sum + r.decisions, 0);
    const decisionMs = played.reduce((sum, r) => sum + r.decisionMs, 0);
    console.log(
      `  turns ${mean((r) => r.turns).toFixed(1)} avg, game ${(mean((r) => r.ms) / 1000).toFixed(1)}s avg, ` +
        `decision ${(decisionMs / Math.max(1, decisions)).toFixed(2)}ms avg / ${worst.maxDecisionMs.toFixed(0)}ms worst (seed ${worst.seed})`,
    );
  }
  for (const e of summarise(results).errors) console.log(`  ERROR seed ${e.seed}: ${e.error}`);
}

const startedAt = Date.now();
const elapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
console.log(
  `bench: ${games} games, ${players} players, horizon=${horizon}, rollout=${rollout ?? "default"}, options=${JSON.stringify(botOptions)}, ${workers} workers`,
);
if (JSON.stringify(baseWeights) !== JSON.stringify(DEFAULT_WEIGHTS)) console.log(`weights: ${flag("weights", "{}")}`);

let recorded = [];
let onResult;
if (checkpoint !== null) {
  const config = { weights: baseWeights, players, horizon, rollout: rollout ?? null, botOptions };
  recorded = loadCheckpoint(checkpoint, config).filter(
    (r) => r.seed > seedOffset && r.seed <= seedOffset + games,
  );
  if (recorded.length > 0) console.log(`checkpoint: ${recorded.length}/${games} games already played`);
  onResult = (result) => appendFileSync(checkpoint, `${JSON.stringify(result)}\n`);
}
const skip = new Set(recorded.map((r) => r.seed));
const played = await runMatch(baseWeights, seedOffset, games, { skip, onResult });
const results = [...recorded, ...played].sort((x, y) => x.seed - y.seed);
const summary = summarise(results);
console.log(`v2 vs v1: ${fmt(summary)}   (${elapsed()})`);
report(results);
if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify({ weights: baseWeights, players, summary, results }, null, 2));
}
