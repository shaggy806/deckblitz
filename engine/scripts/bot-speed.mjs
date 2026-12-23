// How long whole bot games take, and where the time goes: the yardstick for
// making games finish sooner (the user, 2026-12-15: a full bot game, even one
// with a wild end game, in a minute or two).
//
// Plays each game once, every seat v2, on count budgets (so a seed replays and
// two builds that choose alike play the same game), and prints its seconds,
// its turns, its slowest turns and which kinds of decision the time went to.
// `--out` keeps every figure; `--against` reads such a file back and prints
// the two side by side, saying for each game whether it was the same one move
// for move (`digest`, a running hash of every action) or where it parted.
//
//   npm run bot:speed -w engine -- --decks "The Ur-Dragon,Lathril,Ureni,Giada" --seeds 1-4
//   node scripts/bot-speed.mjs --games ../.scratch/speed/games.txt --out ../.scratch/speed/a.json
//   node scripts/bot-speed.mjs --games … --out b.json --against a.json
//
// Flags: --decks "A,B,C,D[;…]" with --seed N or --seeds "1-4" (deck names as
// `bot:watch` reads them, or deck files), or --games FILE (a line a game:
// `seed | A,B,C,D | label`, `#` for a comment); --parallel N (default 6, the
// development PC's fast cores: past that the games slow each other down and
// the seconds stop comparing); --minutes N (a game past it is stopped, default
// 10, and reported by how far it got); --max-turns N (default 100);
// --options JSON (`EvalBotController` options for every seat); --budget
// MS|live|work[:EACH[,OWN,OTHERS]] (a clock instead of counts: the wall's, on
// which a game doesn't replay, or the engine's own work, on which it does);
// --dist PATH (another build's index.js); --prof DIR (a CPU profile a game);
// --only N[,M] (those lines of the list, from 1). It plays `dist/`: build
// first, and nothing else heavy running.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { clockOf } from "./bot-clock.mjs";
import { seatBot } from "./combo-table.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const MARK = "@@speed ";
const pad = (v, n) => String(v).padStart(n);

if (args.includes("--one")) await playOne(JSON.parse(readFileSync(0, "utf8")));
else await playAll();

/** One game, in a process of its own: the job comes in on stdin (its decks
 * already read, so this loads one build and no other), its figures go out as
 * one JSON line. */
async function playOne({ decks, seed, dist, options, budget, maxTurns, minutes }) {
  const E = await import(pathToFileURL(resolve(dist)).href);
  const registry = E.createDefaultRegistry();
  const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(E.asPlayerId);
  const given = options.weights === undefined ? options : { ...options, weights: { ...E.DEFAULT_WEIGHTS, ...options.weights } };
  const clock = clockOf(E, budget);
  const turns = [];
  const kinds = {};
  const slow = [];
  // Every decision that took a millisecond or more: [turn, own turn?, what
  // was asked, how it was answered, simulations, ms].
  const each = [];
  let digest = 2166136261;
  const digests = [];
  let decisions = 0;
  let simulations = 0;
  let game = null;
  const controllers = {};
  for (const seat of seats) {
    const bot = seatBot(E, seat, registry, { ...given, ...clock });
    const act = bot.act.bind(bot);
    bot.act = (view) => {
      const s = view.state;
      const { number, step } = s.turn;
      const board = s.zones.shared.battlefield.length;
      const asked = s.awaiting?.kind ?? "priority";
      const own = s.turnOrder[s.turn.activePlayerIndex] === seat;
      const before = performance.now();
      const action = act(view);
      const ms = performance.now() - before;
      const audit = bot.lastDecision;
      const sims = audit?.simulations ?? 0;
      decisions += 1;
      simulations += sims;
      const text = JSON.stringify(action);
      for (let i = 0; i < text.length; i += 1) digest = Math.imul(digest ^ text.charCodeAt(i), 16777619) >>> 0;
      const turn = (turns[number] ??= { turn: number, ms: 0, decisions: 0, sims: 0, board: 0 });
      turn.ms += ms;
      turn.decisions += 1;
      turn.sims += sims;
      turn.board = Math.max(turn.board, board);
      digests[number] = digest;
      const key = `${asked}${asked === "priority" ? (own ? " own turn" : " others' turn") : ""}: ${audit?.via ?? "-"}`;
      const kind = (kinds[key] ??= { n: 0, ms: 0, sims: 0 });
      kind.n += 1;
      kind.ms += ms;
      kind.sims += sims;
      if (ms >= 1) each.push([number, own ? 1 : 0, asked, audit?.via ?? "-", sims, Math.round(ms)]);
      if (ms > 300) slow.push({ turn: number, step, seat, asked, via: audit?.via ?? null, sims, ms: Math.round(ms), board, action: action.type });
      return action;
    };
    controllers[seat] = bot;
  }
  const started = performance.now();
  const cpu = process.cpuUsage();
  let error = null;
  const limit = minutes * 60_000;
  let stopped = false;
  try {
    game = E.Game.create({
      seed,
      registry,
      controllers,
      mulligans: true,
      rules: E.COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    game.advanceUntil((s) => {
      if (performance.now() - started > limit) stopped = true;
      return s.result.over || s.turn.number > maxTurns || stopped;
    });
  } catch (e) {
    error = String(e?.stack ?? e).slice(0, 600);
  }
  const used = process.cpuUsage(cpu);
  const state = game?.state;
  slow.sort((a, b) => b.ms - a.ms);
  const row = {
    seed,
    decks: decks.map((d) => d.name),
    seconds: +((performance.now() - started) / 1000).toFixed(1),
    cpuSeconds: +((used.user + used.system) / 1e6).toFixed(1),
    lastTurn: state?.turn.number ?? 0,
    over: state?.result.over ?? false,
    stopped,
    winner: state?.result.winner == null ? null : (decks[seats.indexOf(state.result.winner)]?.name ?? state.result.winner),
    digest: digest.toString(16),
    digests: digests.map((d) => (d === undefined || d === null ? null : d.toString(16))),
    decisions,
    simulations,
    turns: turns.filter((t) => t !== undefined && t !== null).map((t) => ({ ...t, ms: Math.round(t.ms) })),
    kinds,
    slow: slow.slice(0, 40),
    each,
    error,
  };
  process.stdout.write(`\n${MARK}${JSON.stringify(row)}\n`);
  process.exit(0);
}

async function playAll() {
  const range = (text) =>
    text.split(",").flatMap((part) => {
      const [from, to] = part.split("-").map(Number);
      return Array.from({ length: (to ?? from) - from + 1 }, (_, i) => from + i);
    });
  const file = flag("games", null);
  let games =
    file === null
      ? flag("decks", "The Ur-Dragon,Lathril,Ureni,Giada")
          .split(";")
          .flatMap((set) => range(flag("seeds", flag("seed", "1"))).map((seed) => ({ seed, decks: set.split(",").map((d) => d.trim()), label: null })))
      : readFileSync(file, "utf8")
          .split(/\r?\n/)
          .filter((line) => line.trim() !== "" && !line.trim().startsWith("#"))
          .map((line) => {
            const [seed, decks, label] = line.split("|").map((x) => x.trim());
            return { seed: Number(seed), decks: decks.split(",").map((d) => d.trim()), label: label ?? null };
          });
  games = games.map((g, i) => ({ ...g, index: i }));
  const only = flag("only", null);
  if (only !== null) {
    const wanted = new Set(range(only));
    games = games.filter((g) => wanted.has(g.index + 1));
  }
  const { findDeck } = await import("./tool-decks.mjs");
  const passed = {
    dist: resolve(flag("dist", resolve(HERE, "../dist/index.js"))),
    options: JSON.parse(flag("options", "{}")),
    budget: flag("budget", null),
    maxTurns: Number(flag("max-turns", "100")),
    minutes: Number(flag("minutes", "10")),
  };
  const parallel = Math.max(1, Number(flag("parallel", "6")));
  const prof = flag("prof", null);
  if (prof !== null) mkdirSync(resolve(prof), { recursive: true });
  const againstFile = flag("against", null);
  const against = againstFile === null ? null : JSON.parse(readFileSync(againstFile, "utf8")).games;
  const nameOf = (g, row) => g.label ?? `${(row?.decks ?? g.decks).map((d) => d.split(" by ")[0].split(",")[0]).join("/")} s${g.seed}`;
  console.log(`bot:speed — ${games.length} games, ${parallel} at a time, stopped at ${passed.minutes} min${Object.keys(passed.options).length > 0 ? `, options ${JSON.stringify(passed.options)}` : ""}`);
  const rows = [];
  const queue = [...games];
  const run = async () => {
    while (queue.length > 0) {
      const g = queue.shift();
      const row = await new Promise((done) => {
        const child = spawn(
          process.execPath,
          [
            ...(prof === null ? [] : ["--cpu-prof", `--cpu-prof-dir=${resolve(prof)}`, `--cpu-prof-name=game-${g.index + 1}.cpuprofile`]),
            fileURLToPath(import.meta.url),
            "--one",
          ],
          { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
        );
        child.stdin.end(JSON.stringify({ ...passed, decks: g.decks.map(findDeck), seed: g.seed }));
        let out = "";
        let err = "";
        child.stdout.on("data", (c) => (out += c));
        child.stderr.on("data", (c) => (err += c));
        child.on("close", (code) => {
          const line = out.split("\n").find((l) => l.startsWith(MARK));
          done(line === undefined ? { seed: g.seed, error: `no result (exit ${code}): ${err.slice(-400)}` } : JSON.parse(line.slice(MARK.length)));
        });
      });
      const full = { ...row, label: nameOf(g, row), index: g.index };
      rows.push(full);
      printGame(full, against?.find((b) => b.label === full.label) ?? null);
    }
  };
  const started = Date.now();
  await Promise.all(Array.from({ length: Math.min(parallel, games.length) }, run));
  rows.sort((a, b) => a.index - b.index);
  printTotals(rows, against, (Date.now() - started) / 1000);
  const out = flag("out", null);
  if (out !== null) writeFileSync(resolve(out), JSON.stringify({ at: new Date().toISOString(), ...passed, parallel, games: rows }));
}

/** Where two plays of a game part: the first turn whose running hash differs.
 * A play stopped by its minutes is compared as far as its last whole turn. */
function parted(a, b) {
  if (a.digest === b.digest) return null;
  const whole = (row) => (row.stopped ? row.lastTurn - 1 : (row.digests?.length ?? 0) - 1);
  const last = a.stopped || b.stopped ? Math.min(whole(a), whole(b)) : Math.max(whole(a), whole(b));
  for (let t = 0; t <= last; t += 1) if ((a.digests?.[t] ?? null) !== (b.digests?.[t] ?? null)) return t;
  return null;
}

function printGame(row, before) {
  if (row.decks === undefined) {
    console.log(`  ${row.label}: ${row.error}`);
    return;
  }
  const how = row.error !== null ? `ERROR ${row.error.split("\n")[0]}` : row.over ? `won by ${row.winner ?? "nobody"}` : row.stopped ? "STOPPED" : "turn cap";
  const worst = [...row.turns].sort((a, b) => b.ms - a.ms).slice(0, 3).map((t) => `t${t.turn} ${(t.ms / 1000).toFixed(0)} s`).join(", ");
  let versus = "";
  if (before?.seconds !== undefined) {
    const at = parted(row, before);
    versus = `  [was ${before.seconds} s, t${before.lastTurn}${before.stopped ? " stopped" : ""}: ${at === null ? "same game" : `parts at t${at}`}]`;
  }
  console.log(`  ${pad(row.seconds, 7)} s  t${row.lastTurn}  ${row.label}  ${how}; ${row.decisions} decisions, ${row.simulations} sims; slowest ${worst}${versus}`);
}

function printTotals(rows, against, wall) {
  const played = rows.filter((r) => r.decks !== undefined);
  const secs = played.map((r) => r.seconds).sort((a, b) => a - b);
  const sum = secs.reduce((n, s) => n + s, 0);
  const at = (q) => secs[Math.min(secs.length - 1, Math.floor(secs.length * q))] ?? 0;
  console.log(
    `${played.length} games in ${wall.toFixed(0)} s of wall clock: ${sum.toFixed(0)} s of play, median ${at(0.5)} s, slowest ${at(1)} s; ` +
      `${played.filter((r) => r.over).length} finished, ${played.filter((r) => r.stopped).length} stopped, ${played.filter((r) => r.error !== null).length} errors; ` +
      `${played.filter((r) => r.over && r.seconds <= 120).length} done within two minutes`,
  );
  if (against !== null) {
    const pairs = played.map((r) => [r, against.find((b) => b.label === r.label)]).filter(([, b]) => b?.seconds !== undefined);
    const same = pairs.filter(([r, b]) => parted(r, b) === null);
    const total = (list, i) => list.reduce((n, p) => n + p[i].seconds, 0);
    console.log(`against the earlier run: ${total(pairs, 1).toFixed(0)} s -> ${total(pairs, 0).toFixed(0)} s over ${pairs.length} games; ${same.length} the same move for move (${total(same, 1).toFixed(0)} s -> ${total(same, 0).toFixed(0)} s)`);
  }
  const kinds = {};
  for (const r of played)
    for (const [k, v] of Object.entries(r.kinds)) {
      const all = (kinds[k] ??= { n: 0, ms: 0, sims: 0 });
      all.n += v.n;
      all.ms += v.ms;
      all.sims += v.sims;
    }
  const ms = Object.values(kinds).reduce((n, k) => n + k.ms, 0);
  console.log("where the bots' time went");
  for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1].ms - a[1].ms).slice(0, 18)) {
    console.log(`  ${pad(((100 * v.ms) / ms).toFixed(1), 5)}%  ${pad((v.ms / 1000).toFixed(0), 6)} s  ${pad(v.n, 7)} × ${k}: ${v.sims} sims${v.sims > 0 ? `, ${(v.ms / v.sims).toFixed(1)} ms a sim` : ""}`);
  }
}
