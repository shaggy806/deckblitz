// Does a bot setting cost games? One seat plays with `--new` options and the
// other three with `--old`, in the same build, and every deck of a table takes
// the tested seat once a seed, so that the decks' own strength falls out: a
// setting that changes nothing wins one game in four.
//
// It exists for the settings that make the bots faster (the user, 2026-12-15:
// "see just how far you can push optimization without compromising skill"):
// beside the share of games won it prints what each side's thinking took.
// `bot:ab` is the same question of two commits.
//
//   npm run bot:versus -w engine -- --decks "The Ur-Dragon,Lathril,Ureni,Giada" --seeds 1-4 --new '{"sharedPlan":true}'
//   node scripts/bot-versus.mjs --pods FILE --seeds 1-2 --new-budget work:1000 --parallel 12
//
// Flags: --decks "A,B,C,D[;…]" (names as `bot:watch` reads them, or deck
// files), or --pods FILE (a table a line); --seeds "1-4"; --new JSON, --old
// JSON (`EvalBotController` options, default {}); --new-budget, --old-budget
// (`work[:EACH[,OWN,OTHERS]]`, as `bot:speed`'s; counts when left out);
// --parallel N (default 10); --minutes N (a game past it is stopped and counts
// as an even share, default 20); --max-turns N (default 100); --dist PATH;
// --out FILE (an NDJSON of every game; the same command again resumes it);
// --watch-port N (default 4021) and --no-watch: it prints an address where the
// games done, the ones playing and every table's results show as they come
// (`versus-page.mjs`).
// On counts and the work clock a game is the same however busy the machine, so
// it may run beside other work; a wall-clock budget would not be.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { budgetWords, clockOf } from "./bot-clock.mjs";
import { keyOf, serveProgress, thinking, winShare } from "./versus-page.mjs";
import { seatBot } from "./combo-table.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MARK = "@@versus ";
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

if (args.includes("--one")) await playOne(JSON.parse(readFileSync(0, "utf8")));
else await playAll();

/** One game, in a process of its own; `tested` is the seat with the new options. */
async function playOne({ decks, seed, tested, dist, sides, maxTurns, minutes }) {
  const E = await import(pathToFileURL(resolve(dist)).href);
  const registry = E.createDefaultRegistry();
  const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(E.asPlayerId);
  const ms = seats.map(() => 0);
  const controllers = {};
  seats.forEach((seat, i) => {
    const { options, budget } = i === tested ? sides.new : sides.old;
    const weights = options.weights === undefined ? {} : { weights: { ...E.DEFAULT_WEIGHTS, ...options.weights } };
    const bot = seatBot(E, seat, registry, { ...options, ...weights, ...clockOf(E, budget) });
    const act = bot.act.bind(bot);
    bot.act = (view) => {
      const before = performance.now();
      const action = act(view);
      ms[i] += performance.now() - before;
      return action;
    };
    controllers[seat] = bot;
  });
  const started = performance.now();
  let game = null;
  let error = null;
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
      if (performance.now() - started > minutes * 60_000) stopped = true;
      return s.result.over || s.turn.number > maxTurns || stopped;
    });
  } catch (e) {
    error = String(e?.stack ?? e).slice(0, 600);
  }
  const state = game?.state;
  const row = {
    seed,
    decks: decks.map((d) => d.name),
    tested,
    winner: state?.result.winner == null ? null : seats.indexOf(state.result.winner),
    over: state?.result.over ?? false,
    turns: state?.turn.number ?? 0,
    seconds: +((performance.now() - started) / 1000).toFixed(1),
    seatSeconds: ms.map((x) => +(x / 1000).toFixed(1)),
    stopped,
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
  const file = flag("pods", null);
  const tables = (file === null ? flag("decks", "The Ur-Dragon,Lathril,Ureni,Giada").split(";") : readFileSync(file, "utf8").split(/\r?\n/))
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => line.split(",").map((d) => d.trim()));
  const { findDeck } = await import("./tool-decks.mjs");
  const passed = {
    dist: resolve(flag("dist", resolve(HERE, "../dist/index.js"))),
    sides: {
      new: { options: JSON.parse(flag("new", "{}")), budget: flag("new-budget", null) },
      old: { options: JSON.parse(flag("old", "{}")), budget: flag("old-budget", null) },
    },
    maxTurns: Number(flag("max-turns", "100")),
    minutes: Number(flag("minutes", "20")),
  };
  // Every table's first game before any one's second, so that a run stopped
  // early has seen them all.
  const jobs = range(flag("seeds", "1")).flatMap((seed) =>
    Array.from({ length: Math.max(...tables.map((t) => t.length)) }, (_, tested) => tested).flatMap((tested) =>
      tables.filter((t) => tested < t.length).map((decks) => ({ seed, tested, decks })),
    ),
  );
  const out = flag("out", null);
  const rows = [];
  const have = new Set();
  if (out !== null) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    if (existsSync(resolve(out))) {
      for (const line of readFileSync(resolve(out), "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const row = JSON.parse(line);
        rows.push(row);
        have.add(keyOf(row.seed, row.tested, row.decks));
      }
    }
  }
  const dealt = jobs
    .map((job) => ({ ...job, decks: job.decks.map(findDeck) }))
    .map((job) => ({ ...job, names: job.decks.map((d) => d.name) }));
  const queue = dealt.filter((job) => !have.has(keyOf(job.seed, job.tested, job.names)));
  const parallel = Math.max(1, Number(flag("parallel", "10")));
  console.log(`bot:versus — ${jobs.length} games (${rows.length} already played), ${parallel} at a time`);
  console.log(`  new: ${JSON.stringify(passed.sides.new)}\n  old: ${JSON.stringify(passed.sides.old)}`);
  const started = Date.now();
  const running = new Map();
  if (!args.includes("--no-watch")) {
    const side = ({ options, budget }) => `${budgetWords(budget)}${Object.keys(options).length > 0 ? ` and ${JSON.stringify(options)}` : ""}`;
    const already = rows.length;
    const page = await serveProgress(Number(flag("watch-port", "4021")), () => ({
      title: "Does a bot setting cost games?",
      about: `One seat plays on ${side(passed.sides.new)}, against seats on ${side(passed.sides.old)}; every deck of a table is tested once a seed.`,
      startedAt: started,
      already,
      jobs: dealt,
      rows,
      running,
    }));
    console.log(page === null ? "  (no page to watch: the port is taken, --watch-port N for another)" : `  watch it at ${page}`);
  }
  const run = async () => {
    while (queue.length > 0) {
      const { names, ...job } = queue.shift();
      const key = keyOf(job.seed, job.tested, names);
      running.set(key, Date.now());
      const row = await new Promise((done) => {
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--one"], {
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
        });
        child.stdin.end(JSON.stringify({ ...passed, ...job }));
        let text = "";
        let err = "";
        child.stdout.on("data", (c) => (text += c));
        child.stderr.on("data", (c) => (err += c));
        child.on("close", (code) => {
          const line = text.split("\n").find((l) => l.startsWith(MARK));
          done(
            line === undefined
              ? { seed: job.seed, tested: job.tested, decks: job.decks.map((d) => d.name), winner: null, over: false, error: `no result (exit ${code}): ${err.slice(-300)}` }
              : JSON.parse(line.slice(MARK.length)),
          );
        });
      });
      rows.push(row);
      running.delete(key);
      if (out !== null) appendFileSync(resolve(out), `${JSON.stringify(row)}\n`);
      const how = row.error ? `ERROR ${row.error.split("\n")[0]}` : row.over ? (row.winner === row.tested ? "new won" : `lost to ${short(row.decks[row.winner] ?? "nobody")}`) : row.stopped ? "STOPPED" : "turn cap";
      console.log(`  s${row.seed} ${short(row.decks[row.tested])} of ${row.decks.map(short).join("/")}: ${how}, t${row.turns}, ${row.seconds} s | ${summary(rows)}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, run));
  console.log(`\n${rows.length} games in ${((Date.now() - started) / 60_000).toFixed(0)} min: ${summary(rows)}`);
  const failed = rows.filter((r) => r.error || !r.over);
  if (failed.length > 0) console.log(`${failed.length} not played out, each an even share: ${failed.map((r) => `s${r.seed} seat ${r.tested} ${r.decks.map(short).join("/")}`).join("; ")}`);
}

function short(name) {
  return name.split(" by ")[0].split(",")[0].slice(0, 18);
}

/** The tested seat's share of the games so far, and what a seat's thinking
 * took on either side. */
function summary(rows) {
  if (rows.length === 0) return "no games";
  const { share, low, high, even } = winShare(rows);
  const { tested, others } = thinking(rows);
  const percent = (x) => (100 * x).toFixed(1);
  return `new wins ${percent(share)}% of ${rows.length} (even ${(100 * even).toFixed(0)}%; 95% ${percent(low)}-${percent(high)}); seconds a game: new ${tested.toFixed(1)}, old ${others.toFixed(1)}`;
}
