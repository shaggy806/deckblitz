// Hunting laggy turns: random four-player Commander games between decks drawn
// from the tool decks (`tool-decks.mjs`: the strong decks, the starter decks and
// the tooling precons), every seat v2 at the live rooms' clock, timing what a
// player at the table would wait through. Three kinds of stall are flagged:
//
//   gap       the engine's own work between two decisions (resolving, triggers,
//             state-based actions, the legal-action list): no bot budget caps
//             it — a Krenko loop under Mana Echoes spent hours here (COMPLETED,
//             Bots, 2026-11-29);
//   decision  one bot decision far over its clock (the search is cut at the
//             budget, so what's left is work outside it: enumerating actions,
//             one long simulation);
//   turn      a whole turn's wall time.
//
// Clocked games don't replay from the seed, so every action the bots return is
// kept (the main thread holds each game's log as it comes, so a worker killed
// for a hang still leaves its log), and a game with a flag is written to
// `<out>/games/seed-N.json`: its decks and its actions. `--rebuild` plays one
// back with scripted seats and saves the position at a flag, for a probe or a
// profile:
//
//   npm run bot:lag -w engine -- --games 24 [--first-seed 1] [--workers 6] [--pool tool|strong|bench]
//   npm run bot:lag -w engine -- --sum                  # the summary of the last run again
//   npm run bot:lag -w engine -- --rebuild .scratch/lag-hunt/games/seed-7.json --at 1234 [--snap out.json]
//
// `--at N` stops as the N-th decision is asked (a flag's `ask`), saving the
// state there: for a gap, rebuild at the ask before it (`ask - 1`) and resume
// with the logged action first (`--rebuild … --at N --play`: plays the logged
// action then times the engine to the next decision, under whatever profiler
// node runs with).
//
// Flags: --gap MS (default 1000), --slow MS (decision, default 2500),
// --turn-slow S (default 60), --budget live|MS (default live), --game-cap S
// (default 900; a worker past it by 120 s is killed and reported as a hang),
// --out DIR (default .scratch/lag-hunt, emptied first).
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { performance } from "node:perf_hooks";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { seatBot } from "./combo-table.mjs";
import { finishGame, keepGame } from "./keep-game.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : f;
};
const has = (n) => args.includes(`--${n}`);
const OUT = resolve(flag("out", join(HERE, "../../.scratch/lag-hunt")));
const lines = (file) => {
  if (!existsSync(file)) return [];
  const text = readFileSync(file, "utf8").trim();
  return text === "" ? [] : text.split("\n").map((l) => JSON.parse(l));
};

/** A small, seeded shuffle (mulberry32), so a seed always deals the same decks. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function decksFor(seed, pool) {
  if (pool === "bench") {
    const { tableFor } = await import("./bot-seating.mjs");
    return tableFor(seed, 4).decks;
  }
  const { TOOL_DECKS } = await import("./tool-decks.mjs");
  const { STRONG_DECKS } = await import("../dist/index.js");
  const list = pool === "strong" ? STRONG_DECKS : TOOL_DECKS;
  const rnd = seeded(seed * 7919 + 17);
  const order = list.map((d) => ({ d, k: rnd() })).sort((a, b) => a.k - b.k);
  return order.slice(0, 4).map((x) => x.d);
}

function summarise() {
  const flags = lines(join(OUT, "flags.ndjson"));
  const games = lines(join(OUT, "games.ndjson"));
  const pad = (v, n) => String(v).padStart(n);
  console.log(`${games.length} games, ${games.reduce((n, g) => n + (g.wallS ?? 0), 0)} s of play; ${flags.length} flags`);
  for (const g of games) {
    console.log(
      `  seed ${pad(g.seed, 3)} ${g.error ? `ERROR ${g.error}` : `${g.over ? "over" : "unfinished"} t${g.turns}, ${g.wallS} s, worst gap ${g.worstGap} ms, worst decision ${g.worstDecision} ms, worst turn ${g.worstTurnS} s`}  — ${g.decks.join(" / ")}`,
    );
  }
  for (const kind of ["hang", "gap", "decision", "turn"]) {
    const fs = flags.filter((f) => f.kind === kind).sort((a, b) => b.ms - a.ms);
    if (fs.length === 0) continue;
    console.log(`\n${kind}s (${fs.length}), worst first:`);
    for (const f of fs.slice(0, 25)) {
      console.log(
        `  ${pad(Math.round(f.ms), 7)} ms  seed ${f.seed} ask ${f.ask} t${f.turn} ${f.step} ${f.seat ?? ""} board ${f.board} objects ${f.objects} stack ${f.stack}` +
          `${f.pool ? ` pool ${f.pool}` : ""}${f.after ? `  after ${f.after}` : ""}${f.decision ? `  ${f.decision}` : ""}${f.top ? `  top: ${f.top}` : ""}`,
      );
    }
  }
}

if (isMainThread && has("rebuild")) {
  // Play a kept game back, the logged actions fed to every seat in order.
  const file = resolve(flag("rebuild", ""));
  const at = Number(flag("at", "Infinity"));
  const rec = JSON.parse(readFileSync(file, "utf8"));
  const engine = await import("../dist/index.js");
  const { COMMANDER_RULES, Game, createDefaultRegistry } = engine;
  const registry = createDefaultRegistry();
  const seats = ["alice", "bob", "carol", "dave"].slice(0, rec.decks.length);
  let asked = 0;
  let game = null;
  let stopped = false;
  const controllers = {};
  for (const seat of seats) {
    controllers[seat] = {
      act(view) {
        if (asked === at && !stopped) {
          stopped = true;
          const snap = resolve(flag("snap", join(dirname(file), `${rec.seed}-ask${at}.json`)));
          writeFileSync(snap, engine.jsonKeepingBlanks({ ...game.snapshot(), eventLog: [] }));
          console.log(`ask ${at}: turn ${view.state.turn.number} ${view.state.turn.step}, ${seat} — saved ${snap}`);
          if (!has("play")) process.exit(0);
          const action = rec.actions[asked];
          asked += 1;
          // From here the logged action, then v2 at the clock: time the engine to the next ask.
          const t0 = performance.now();
          for (const s of seats) {
            const bot = seatBot(engine, s, registry, { timeBudgetMs: engine.LIVE_BOT_BUDGET_MS ?? 1000 });
            controllers[s].act = (v) => {
              console.log(`next decision after ${Math.round(performance.now() - t0)} ms (turn ${v.state.turn.number} ${v.state.turn.step})`);
              process.exit(0);
              return bot.act(v);
            };
          }
          return action.action;
        }
        const entry = rec.actions[asked];
        if (entry === undefined) throw new Error(`the log ran out at ask ${asked}`);
        if (entry.seat !== seat) throw new Error(`ask ${asked}: the log has ${entry.seat}, the game asks ${seat}`);
        asked += 1;
        return entry.action;
      },
    };
  }
  game = Game.create({
    seed: rec.seed,
    registry,
    controllers,
    mulligans: true,
    rules: COMMANDER_RULES,
    decks: seats.map((player, i) => ({ player, cards: rec.decks[i].cards, commanders: rec.decks[i].commanders })),
  });
  game.advanceUntil(() => false);
  console.log(`the game ended at ask ${asked}, turn ${game.state.turn.number}`);
} else if (isMainThread && has("sum")) {
  summarise();
} else if (isMainThread) {
  const workers = Math.max(1, Math.min(8, Number(flag("workers", "6"))));
  const games = Number(flag("games", "12"));
  const firstSeed = Number(flag("first-seed", "1"));
  const capS = Number(flag("game-cap", "900"));
  const data = {
    pool: flag("pool", "tool"),
    budget: flag("budget", "live"),
    gapMs: Number(flag("gap", "1000")),
    slowMs: Number(flag("slow", "2500")),
    turnSlowS: Number(flag("turn-slow", "60")),
    gameCapMs: capS * 1000,
  };
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, "games"), { recursive: true });
  const queue = Array.from({ length: games }, (_, i) => firstSeed + i);
  console.error(`bot:lag — ${games} games from seed ${firstSeed}, pool ${data.pool}, budget ${data.budget}, ${workers} workers, to ${OUT}`);
  let live = 0;
  await new Promise((done) => {
    const spawn = () => {
      if (queue.length === 0) {
        if (live === 0) done();
        return;
      }
      live += 1;
      const seed = queue.shift();
      const started = Date.now();
      const w = new Worker(new URL(import.meta.url), {
        workerData: { ...data, seed },
        resourceLimits: { maxOldGenerationSizeMb: 3072, maxYoungGenerationSizeMb: 64 },
      });
      const actions = [];
      let decks = null;
      let flagged = false;
      let where = null;
      let lastAt = Date.now();
      let finished = false;
      const keep = () => writeFileSync(join(OUT, "games", `seed-${seed}.json`), JSON.stringify({ seed, decks, actions }));
      const killer = setInterval(() => {
        const over = Date.now() - started > data.gameCapMs + 120_000;
        if (!over) return;
        const f = { kind: "hang", seed, ask: actions.length, ms: Date.now() - lastAt, ...(where ?? {}) };
        appendFileSync(join(OUT, "flags.ndjson"), JSON.stringify(f) + "\n");
        keep();
        w.terminate();
        finish({ seed, decks: (decks ?? []).map((d) => d.name), error: `killed past the cap, ${Math.round(f.ms / 1000)} s since the last decision (t${where?.turn} ${where?.step})` });
      }, 5000);
      const finish = (row) => {
        if (finished) return;
        finished = true;
        clearInterval(killer);
        if (flagged || row.error) keep();
        appendFileSync(join(OUT, "games.ndjson"), JSON.stringify(row) + "\n");
        console.error(
          `  seed ${seed}: ${row.error ? `ERROR ${row.error}` : `${row.over ? "over" : "unfinished"} t${row.turns}, ${row.wallS} s, worst gap ${row.worstGap} ms, decision ${row.worstDecision} ms, turn ${row.worstTurnS} s`}`,
        );
        live -= 1;
        spawn();
      };
      w.on("message", (m) => {
        if (m.type === "decks") decks = m.decks;
        else if (m.type === "action") {
          actions.push({ seat: m.seat, action: m.action });
          lastAt = Date.now();
          where = m.where;
        } else if (m.type === "flag") {
          flagged = true;
          appendFileSync(join(OUT, "flags.ndjson"), JSON.stringify(m.flag) + "\n");
        } else if (m.type === "done") finish(m.row);
      });
      w.on("error", (e) => finish({ seed, decks: (decks ?? []).map((d) => d.name), error: String(e?.message ?? e) }));
      w.on("exit", () => finish({ seed, decks: (decks ?? []).map((d) => d.name), error: "the worker exited without a result" }));
    };
    for (let i = 0; i < workers; i += 1) spawn();
  });
  summarise();
  process.exit(0);
} else {
  const { pool, budget, gapMs, slowMs, turnSlowS, gameCapMs, seed } = workerData;
  const engine = await import("../dist/index.js");
  const { COMMANDER_RULES, createDefaultRegistry } = engine;
  const registry = createDefaultRegistry();
  const decks = await decksFor(seed, pool);
  parentPort.postMessage({ type: "decks", decks: decks.map((d) => ({ name: d.name, cards: d.cards, commanders: d.commanders })) });
  const seats = ["alice", "bob", "carol", "dave"];
  const budgetMs = budget === "live" ? (engine.LIVE_BOT_BUDGET_MS ?? 1000) : Number(budget);
  const name = (s, id) => (id === undefined ? undefined : s.objects[id]?.cardName);
  const poolText = (s) =>
    s.turnOrder
      .map((p) => {
        const units = s.players[p].manaPool;
        const n = units.reduce((k, u) => k + (u.count ?? 1), 0);
        return n >= 20 ? `${p}:${n}/${units.length}` : null;
      })
      .filter(Boolean)
      .join(",");
  const where = (s) => {
    const st = s.zones.shared.stack;
    return {
      turn: s.turn.number,
      step: s.turn.step,
      board: s.zones.shared.battlefield.reduce((n, id) => n + (s.objects[id]?.stackCount ?? 1), 0),
      objects: Object.keys(s.objects).length,
      stack: st.length,
      top: st.length === 0 ? undefined : st.slice(-3).map((id) => `${name(s, id)}${(s.objects[id]?.stackCount ?? 1) > 1 ? ` x${s.objects[id].stackCount}` : ""}`).join(" < "),
      pool: poolText(s) || undefined,
    };
  };
  const describe = (s, seat, action) => {
    const src = action.source ?? action.card ?? action.object;
    return `${seat} ${action.type}${typeof src === "string" && s.objects[src] ? ` ${s.objects[src].cardName}` : ""}`;
  };
  let ask = 0;
  let lastReturn = performance.now();
  let lastAction = null;
  let worstGap = 0;
  let worstDecision = 0;
  let worstTurnS = 0;
  let turnNo = -1;
  let turnStart = performance.now();
  const flag = (f) => parentPort.postMessage({ type: "flag", flag: { seed, ...f } });
  const started = performance.now();
  const controllers = {};
  for (const seat of seats) {
    const c = seatBot(engine, seat, registry, { timeBudgetMs: budgetMs });
    const act = c.act.bind(c);
    c.act = (view) => {
      const s = view.state;
      const t0 = performance.now();
      const gap = t0 - lastReturn;
      if (gap > worstGap) worstGap = gap;
      if (gap >= gapMs) flag({ kind: "gap", ms: Math.round(gap), ask, seat, after: lastAction ?? undefined, ...where(s) });
      const action = act(view);
      const ms = performance.now() - t0;
      if (ms > worstDecision) worstDecision = ms;
      if (ms >= slowMs) {
        const a = c.lastDecision;
        flag({
          kind: "decision",
          ms: Math.round(ms),
          ask,
          seat,
          decision: `${a?.kind ?? s.awaiting?.kind ?? "priority"}/${a?.via ?? "-"}, ${a?.simulations ?? 0} sims in ${Math.round(a?.ms ?? 0)} ms -> ${describe(s, seat, action)}`,
          ...where(s),
        });
      }
      lastAction = describe(s, seat, action);
      parentPort.postMessage({ type: "action", seat, action, where: { turn: s.turn.number, step: s.turn.step } });
      ask += 1;
      lastReturn = performance.now();
      return action;
    };
    controllers[seat] = c;
  }
  let error = null;
  let game = null;
  try {
    game = keepGame(engine, "bot:lag", {
      seed,
      registry,
      controllers,
      mulligans: true,
      rules: COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    game.advanceUntil((s) => {
      if (s.turn.number !== turnNo) {
        const now = performance.now();
        const secs = (now - turnStart) / 1000;
        if (turnNo >= 0) {
          if (secs > worstTurnS) worstTurnS = secs;
          if (secs >= turnSlowS) flag({ kind: "turn", ms: Math.round(secs * 1000), ask, turn: turnNo, step: "whole turn", board: where(s).board, objects: where(s).objects, stack: 0 });
        }
        turnNo = s.turn.number;
        turnStart = now;
      }
      return performance.now() - started > gameCapMs;
    });
  } catch (e) {
    error = String(e?.message ?? e).slice(0, 300);
  }
  const wallS = Math.round((performance.now() - started) / 1000);
  finishGame();
  parentPort.postMessage({
    type: "done",
    row: {
      seed,
      decks: decks.map((d) => d.name),
      over: game?.state.result.over ?? false,
      turns: game?.state.turn.number ?? null,
      wallS,
      worstGap: Math.round(worstGap),
      worstDecision: Math.round(worstDecision),
      worstTurnS: Math.round(worstTurnS),
      error,
    },
  });
}
