// Tables of decks nobody tuned the bots for, every seat v2 on the work clock:
// who won and why the others lost, which cards could be cast and weren't,
// which abilities were offered and never used, the mana left over. Or one seat
// on this build against three on another, read by table.
//
//   npm run bot:field -w engine -- --rounds 4 --parallel 14                       # every seat this build
//   npm run bot:field -w engine -- --rotate --old DIST --rounds 2 --no-usage      # one seat new, three old
//   npm run bot:field -w engine -- --rotate --new-options '{"weights":{"life":1}}' --no-usage
//   npm run bot:field -w engine -- --report FILE                                  # read a file again
//
// Decks come from `.scratch/edhrec-average/` (`npm run decks:average`), or
// --dir DIR of `{ name, cards, commanders }` files; --only "Kinnan,Sisay" picks
// some, --pods FILE gives the tables a line each, names between bars.
//
// **Read a rotated run by table, never by game.** Each table of four is played
// four times from one seed with the tested seat going round, and the same deck
// wins all four in most of them, whoever plays it: a deck is worth more than a
// pilot. Counted by game those four look like four results. By table the spread
// is honest: 50 tables tell four or five points apart, and a run called at
// twenty has been wrong by six (2026-12-16, `docs/bot-methods.md`).
//
// Flags: --budget work[:ms/ms/ms] (`bot-clock.mjs`), --new/--old DIST,
// --new-options/--old-options JSON (`weights` over the defaults), --rounds N
// and --from-round N, --tables N, --from-pod N, --parallel N, --max-turns N
// (100), --minutes N (15 a game), --play-out (go on once the tested seat is
// out), --no-usage, --out FILE (a run begun again goes on from it).
import { fork } from "node:child_process";
import os from "node:os";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { clockOf } from "./bot-clock.mjs";
import { askedAfresh } from "./baseline-build.mjs";
import { comboTable } from "./combo-table.mjs";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(ENGINE, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

if (process.env.FIELD_WORKER === "1") await worker();
else if (flag("report", null) !== null) report(readRows(resolve(flag("report"))));
else await main();

async function worker() {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  const load = async (path) => {
    const E = await import(pathToFileURL(resolve(path)).href);
    return { E, registry: E.createDefaultRegistry() };
  };
  const builds = new Map();
  const buildAt = async (path) => {
    if (!builds.has(path)) builds.set(path, await load(path));
    return builds.get(path);
  };
  process.on("message", async (job) => {
    const row = await playOne(job, buildAt);
    process.send(row);
  });
  process.send({ ready: true });
}

async function playOne(job, buildAt) {
  const { decks, seed, tested, sides, maxTurns, minutes, stopWhenOut } = job;
  const N = await buildAt(sides.new.dist);
  const O = sides.old.dist === sides.new.dist ? N : await buildAt(sides.old.dist);
  const { E, registry } = N;
  const seats = ["alice", "bob", "carol", "dave"].slice(0, decks.length).map(E.asPlayerId);
  const usage = seats.map(() => ({ cards: {}, abilities: {}, choices: {}, turns: 0, floats: [], commander: null }));
  const ms = seats.map(() => 0);
  const sims = seats.map(() => 0);
  const controllers = {};
  const started = performance.now();
  let game = null;
  seats.forEach((seat, i) => {
    const side = tested === null || i === tested ? "new" : "old";
    const B = side === "new" ? N : O;
    const { options, budget } = sides[side];
    const weights = options.weights === undefined ? {} : { weights: { ...B.E.DEFAULT_WEIGHTS, ...options.weights } };
    const bot = new B.E.EvalBotController(seat, B.registry, { comboTable, ...options, ...weights, ...clockOf(B.E, budget) });
    if (side === "old") askedAfresh(B.E, bot);
    const act = bot.act.bind(bot);
    const u = usage[i];
    let ownTurn = -1;
    let lastOffer = null;
    const closeTurn = () => {
      if (lastOffer === null) return;
      for (const name of lastOffer.castable) {
        const c = (u.cards[name] ??= { castable: 0, cast: 0, held: 0 });
        c.held += 1;
      }
      u.floats.push([lastOffer.untappedLands, lastOffer.lands, lastOffer.castable.length, lastOffer.hand]);
      lastOffer = null;
    };
    bot.act = (view) => {
      const s = view.state;
      const mine = s.turnOrder[s.turn.activePlayerIndex] === seat;
      if (mine && s.turn.number !== ownTurn) {
        closeTurn();
        ownTurn = s.turn.number;
        u.turns += 1;
        u.seenThisTurn = new Set();
      } else if (!mine && lastOffer !== null) closeTurn();
      const before = performance.now();
      const action = act(view);
      ms[i] += performance.now() - before;
      sims[i] += bot.lastDecision?.simulations ?? 0;
      const me = seat;
      if (s.awaiting === null) {
        const legal = view.legalActions();
        const castable = [];
        for (const l of legal) {
          if (l.kind === "cast-spell" && mine) {
            const name = s.objects[l.card]?.cardName ?? l.cardName;
            if (!castable.includes(name)) castable.push(name);
            if (!u.seenThisTurn.has(`c:${name}`)) {
              u.seenThisTurn.add(`c:${name}`);
              const c = (u.cards[name] ??= { castable: 0, cast: 0, held: 0 });
              c.castable += 1;
            }
          }
          if (l.kind === "activate-ability" && !bot.isManaOnlyAbility?.(l)) {
            const name = `${s.objects[l.source]?.cardName}#${l.abilityIndex}`;
            const key = `a:${s.turn.number}:${name}`;
            if (!(u.seenAny ??= new Set()).has(key)) {
              u.seenAny.add(key);
              const a = (u.abilities[name] ??= { offered: 0, used: 0 });
              a.offered += 1;
            }
          }
        }
        if (mine && (s.turn.step === "postcombat-main" || s.turn.step === "end") && s.zones.shared.stack.length === 0 && action.type === "pass-priority") {
          let lands = 0;
          let untapped = 0;
          for (const id of s.zones.shared.battlefield) {
            const o = s.objects[id];
            if (o?.controller !== me) continue;
            const def = registry.has(o.cardName) ? registry.get(o.cardName) : null;
            if (def?.types.includes("land")) {
              lands += 1;
              if (!o.tapped) untapped += 1;
            }
          }
          if (s.turn.step === "postcombat-main" || lastOffer === null) {
            lastOffer = { castable, untappedLands: untapped, lands, hand: s.zones.perPlayer[me]?.hand.length ?? 0 };
          }
        }
        if (action.type === "cast-spell") {
          const name = s.objects[action.card]?.cardName;
          const c = (u.cards[name] ??= { castable: 0, cast: 0, held: 0 });
          c.cast += 1;
          if (s.objects[action.card]?.isCommander === true) u.commander ??= u.turns;
        } else if (action.type === "activate-ability") {
          const name = `${s.objects[action.source]?.cardName}#${action.abilityIndex}`;
          const a = (u.abilities[name] ??= { offered: 0, used: 0 });
          a.used += 1;
        }
      } else if (s.awaiting.kind === "choose-modes" && s.awaiting.player === me && s.awaiting.minModes === 0) {
        const src = s.objects[s.awaiting.source];
        const host = src?.sourceObjectId != null ? (s.objects[src.sourceObjectId] ?? src) : src;
        const name = host?.cardName ?? "?";
        const c = (u.choices[name] ??= { asked: 0, taken: 0 });
        c.asked += 1;
        if (action.type === "choose-modes" && action.modes.length > 0) c.taken += 1;
      }
      return action;
    };
    controllers[seat] = bot;
  });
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
      return s.result.over || s.turn.number > maxTurns || stopped || (stopWhenOut && tested !== null && s.players[seats[tested]]?.hasLost === true);
    });
  } catch (e) {
    error = String(e?.stack ?? e).slice(0, 900);
  }
  const state = game?.state;
  const lostAt = {};
  const why = {};
  for (const e of game?.eventsOfType?.("player-lost") ?? []) { lostAt[e.player] = Object.keys(lostAt).length; why[seats.indexOf(e.player)] = String(e.reason ?? e.cause ?? "").slice(0, 80); }
  for (const u of usage) {
    delete u.seenThisTurn;
    delete u.seenAny;
  }
  return {
    seed,
    decks: decks.map((d) => d.name),
    tested,
    winner: state?.result.winner == null ? null : seats.indexOf(state.result.winner),
    out: seats.map((p) => state?.players[p]?.hasLost === true),
    lost: Object.keys(lostAt).map((p) => seats.indexOf(p)), why,
    over: state?.result.over ?? false,
    turns: state?.turn.number ?? 0,
    life: seats.map((p) => state?.players[p]?.life),
    seconds: +((performance.now() - started) / 1000).toFixed(1),
    seatSeconds: ms.map((x) => +(x / 1000).toFixed(1)),
    sims,
    stopped,
    error,
    usage: job.usage ? usage : undefined,
  };
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readRows(file) {
  return readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** What a tested seat's game came to: 1 won, 0 lost, its share of a game
 * stopped with it still in. */
function scoreOf(r) {
  if (r.winner === r.tested) return 1;
  if (r.out?.[r.tested] || r.winner !== null) return 0;
  return 1 / Math.max(1, r.out.filter((x) => !x).length);
}

/** A run's reading: a rotated one by full table, any other by deck; and why
 * the seats that lost did. */
function report(rows) {
  const played = rows.filter((r) => !r.error);
  const tables = new Map();
  for (const r of played) tables.set(`${r.seed}|${r.decks.join()}`, [...(tables.get(`${r.seed}|${r.decks.join()}`) ?? []), r]);
  if (played.some((r) => r.tested !== null)) {
    const full = [...tables.values()].filter((t) => t.length === t[0].decks.length).map((t) => t.reduce((a, r) => a + scoreOf(r), 0) / t.length);
    const mean = full.reduce((a, b) => a + b, 0) / Math.max(1, full.length);
    const error = 1.96 * Math.sqrt(full.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, full.length - 1) / Math.max(1, full.length));
    const wins = [0, 1, 2, 3, 4].map((k) => full.filter((f) => Math.round(f * 4) === k).length).join("/");
    console.log(`by full table (${full.length}): the new side ${(100 * mean).toFixed(1)}% ± ${(100 * error).toFixed(1)}, even 25; tables by its wins, 0 to 4: ${wins}`);
    if (full.length < 45) console.log("too few tables to call: the first twenty have been six points out");
  } else {
    const by = new Map();
    for (const t of tables.values()) {
      t[0].decks.forEach((deck, i) => {
        const x = by.get(deck) ?? { tables: 0, won: 0, out: 0 };
        x.tables += 1;
        x.won += t.filter((r) => r.winner === i).length / t.length;
        x.out += t.filter((r) => r.out?.[i]).length / t.length;
        by.set(deck, x);
      });
    }
    const list = [...by].sort((a, b) => a[1].won / a[1].tables - b[1].won / b[1].tables || b[1].out / b[1].tables - a[1].out / a[1].tables);
    for (const [deck, x] of list) console.log(`${(100 * x.won / x.tables).toFixed(0).padStart(4)}% of ${x.tables}, out ${(100 * x.out / x.tables).toFixed(0).padStart(3)}%  ${deck}`);
  }
  const reasons = new Map();
  for (const r of played) for (const why of Object.values(r.why ?? {})) reasons.set(why, (reasons.get(why) ?? 0) + 1);
  if (reasons.size > 0) console.log(`lost by: ${[...reasons].sort((a, b) => b[1] - a[1]).map(([why, n]) => `${why} ${n}`).join("; ")}`);
}

async function main() {
  const dir = resolve(flag("dir", join(ROOT, ".scratch/edhrec-average")));
  let decks = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const deck = JSON.parse(readFileSync(join(dir, f), "utf8"));
    if (deck.cards?.length >= 98) decks.push({ name: deck.name ?? f.replace(/\.json$/, ""), cards: deck.cards, commanders: deck.commanders ?? [] });
  }
  const only = flag("only", null);
  if (only !== null) decks = decks.filter((d) => only.split(",").some((o) => d.name.toLowerCase().includes(o.trim().toLowerCase())));
  const base = join(ENGINE, "dist/index.js");
  const sides = {
    new: { dist: resolve(flag("new", base)), options: JSON.parse(flag("new-options", "{}")), budget: flag("new-budget", flag("budget", "work")) },
    old: { dist: resolve(flag("old", flag("new", base))), options: JSON.parse(flag("old-options", "{}")), budget: flag("old-budget", flag("budget", "work")) },
  };
  const rotate = args.includes("--rotate");
  const rounds = Number(flag("rounds", "4"));
  const fromRound = Number(flag("from-round", "1"));
  const maxTables = Number(flag("tables", "9999"));
  const out = resolve(flag("out", join(ROOT, ".scratch/bot-field.ndjson")));
  mkdirSync(dirname(out), { recursive: true });
  const have = new Set();
  const rows = [];
  if (existsSync(out)) {
    for (const line of readFileSync(out, "utf8").split("\n")) {
      if (line.trim() === "") continue;
      const row = JSON.parse(line);
      rows.push(row);
      have.add(`${row.seed}|${row.tested}|${row.decks.join()}`);
    }
  }
  const jobs = [];
  // --pods FILE: tables a line, names between bars, in place of dealt ones.
  const podsFile = flag("pods", null);
  if (podsFile !== null) {
    const pods = readFileSync(podsFile, "utf8").split("\n").filter(Boolean).map((l) => l.split("|").map((n) => { const d = decks.find((x) => x.name === n); if (!d) throw new Error(`no deck ${n}`); return d; }));
    const from = Number(flag("from-pod", "0"));
    pods.slice(from, from + maxTables).forEach((table, t) => { for (const tested of rotate ? [0, 1, 2, 3] : [null]) jobs.push({ seed: 50000 + from + t, tested, decks: table }); });
  }
  for (let r = fromRound; podsFile === null && r < fromRound + rounds; r += 1) {
    const random = rng(0x5eed + r * 7919 + Number(flag("salt", "0")));
    const order = decks.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const tables = [];
    for (let t = 0; (t + 1) * 4 <= order.length && t < maxTables; t += 1) tables.push(order.slice(t * 4, t * 4 + 4));
    for (const tested of rotate ? [0, 1, 2, 3] : [null]) {
      tables.forEach((table, t) => jobs.push({ seed: r * 1000 + t, tested, decks: table.map((i) => decks[i]) }));
    }
  }
  const common = {
    sides,
    maxTurns: Number(flag("max-turns", "100")),
    minutes: Number(flag("minutes", "15")),
    stopWhenOut: !args.includes("--play-out"),
    usage: !args.includes("--no-usage"),
  };
  const queue = jobs.filter((j) => !have.has(`${j.seed}|${j.tested}|${j.decks.map((d) => d.name).join()}`));
  const parallel = Math.max(1, Number(flag("parallel", "12")));
  console.log(`${decks.length} decks, ${jobs.length} games (${jobs.length - queue.length} already played), ${parallel} at a time`);
  const t0 = Date.now();
  const self = fileURLToPath(import.meta.url);
  const say = (row) => {
    rows.push(row);
    appendFileSync(out, `${JSON.stringify(row)}\n`);
    const n = rows.length;
    const share = rotate ? ` | ${shareOf(rows)}` : "";
    console.log(`${n}/${jobs.length} s${row.seed}${row.tested === null ? "" : ` seat ${row.tested}`} ${row.decks.map((d) => d.slice(0, 16)).join("/")}: ${row.error ? `ERROR ${row.error.split("\n")[0]}` : row.stopped ? "STOPPED" : row.winner === null ? (row.over ? "draw" : `turn ${row.turns}, tested out`) : `won by ${row.decks[row.winner].slice(0, 16)}`}, t${row.turns}, ${row.seconds} s${share}`);
  };
  const runWorker = () =>
    new Promise((done) => {
      let child = null;
      let current = null;
      let timer = null;
      const start = () => {
        child = fork(self, args, { env: { ...process.env, FIELD_WORKER: "1" }, stdio: ["ignore", "ignore", "pipe", "ipc"], execArgv: ["--max-old-space-size=1536"], windowsHide: true });
        let err = "";
        child.stderr.on("data", (c) => (err = (err + c).slice(-600)));
        child.on("message", (m) => {
          if (m.ready) return next();
          clearTimeout(timer);
          current = null;
          say(m);
          next();
        });
        child.on("exit", () => {
          clearTimeout(timer);
          if (current !== null) {
            const job = current;
            current = null;
            say({ seed: job.seed, tested: job.tested, decks: job.decks.map((d) => d.name), winner: null, over: false, turns: 0, error: `worker died: ${err}` });
            if (queue.length > 0) return start();
          }
          done();
        });
      };
      const next = () => {
        const job = queue.shift();
        if (job === undefined) {
          child.removeAllListeners("exit");
          child.kill();
          return done();
        }
        current = job;
        timer = setTimeout(() => child.kill(), (common.minutes + 3) * 60_000);
        child.send({ ...job, ...common });
      };
      start();
    });
  await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, runWorker));
  console.log(`\n${rows.length} games in ${((Date.now() - t0) / 60_000).toFixed(1)} min, in ${out}`);
  report(rows);
}

function shareOf(rows) {
  const tables = new Map();
  for (const r of rows) if (!r.error) tables.set(`${r.seed}|${r.decks.join()}`, [...(tables.get(`${r.seed}|${r.decks.join()}`) ?? []), scoreOf(r)]);
  const full = [...tables.values()].filter((t) => t.length === 4).map((t) => t.reduce((a, b) => a + b, 0) / 4);
  return full.length === 0 ? "no full table yet" : `new ${((100 * full.reduce((a, b) => a + b, 0)) / full.length).toFixed(1)}% by ${full.length} full tables`;
}
