// How many kills the bots miss. From the first main phase of a turn of a kept
// game, every line of up to three plays is tried, whatever the bot would list
// or hold, until our attack as the board then stands or a play itself kills
// someone (`bot/open-kill.ts`'s arithmetic); the line is then played for real,
// v2 in every seat, and v2 plays the same turn from the start. A turn whose
// line kills more players than v2 did is a miss.
//
//   npm run bot:kills -w engine -- games/*/*.json.gz [--rate 0.3] [--parallel 8] [--list 30] [--save DIR]
//
// It knows nothing of whether the kill was wise: with several opponents left
// v2 may have preferred its own turn, and its search is cut at `--nodes`. Read
// "won the game, missed" first. Each miss prints its `game:replay` line, and
// `--save DIR` keeps its position. Runs on `dist/` (the server's too): build
// first. 564 games at 0.6 took a quarter of an hour in eight processes
// (2026-12-22: 286 turns with a kill there, 19 missed, 2 of the 107 that won).

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args.splice(i, 2)[1] : fallback;
};
const rate = Number(flag("rate", "0.3"));
const parallel = Number(flag("parallel", "8"));
const nodes = Number(flag("nodes", "260"));
const list = Number(flag("list", "30"));
const saveTo = flag("save", null);
const part = flag("part", null);
const files = args.filter((a) => !a.startsWith("--"));
if (files.length === 0) throw new Error("bot:kills -- <record.json.gz>… (npm run games:pull)");

if (part === null) {
  await coordinate();
} else {
  await scan(part);
}

/** The games shared out over `parallel` processes, and their totals. */
async function coordinate() {
  const outs = Array.from({ length: Math.min(parallel, files.length) }, (_, i) => join(tmpdir(), `bot-kills-${process.pid}-${i}.json`));
  await Promise.all(
    outs.map(
      (out, i) =>
        new Promise((resolve) => {
          const mine = files.filter((_, k) => k % outs.length === i);
          const more = ["--rate", String(rate), "--nodes", String(nodes), "--part", out, ...(saveTo === null ? [] : ["--save", saveTo])];
          spawn(process.execPath, [fileURLToPath(import.meta.url), ...more, ...mine], { stdio: ["ignore", "ignore", "inherit"] }).on("exit", resolve);
        }),
    ),
  );
  // A process that died has written nothing: its games are said to be missing.
  const parts = outs.flatMap((out, i) => {
    if (existsSync(out)) return [JSON.parse(readFileSync(out, "utf8"))];
    console.log(`a process stopped: its ${files.filter((_, k) => k % outs.length === i).length} games are left out`);
    return [];
  });
  const there = parts.flatMap((p) => p.rows);
  const missed = there.filter((r) => r.missed);
  const wins = there.filter((r) => r.wins);
  const lost = wins.filter((r) => !r.won);
  const turns = parts.reduce((n, p) => n + p.turns, 0);
  console.log(`${files.length} games, ${turns} turns looked at: a kill was there on ${there.length}, missed on ${missed.length}; it won the game on ${wins.length}, missed on ${lost.length}`);
  for (const r of [...lost, ...missed.filter((r) => !lost.includes(r))].slice(0, list)) {
    console.log(`${r.wins ? "WIN" : "   "} ${r.file} turn ${r.turn}, ${r.me}: ${r.line.join(" + ") || "attack"} kills ${r.kills.join(", ")}`);
    console.log(`      v2: ${r.did.join("; ").slice(0, 240)}`);
    console.log(`      npm run game:replay -- ${r.file} --turn ${r.turn}`);
  }
}

async function scan(out) {
  const at = (path) => import(pathToFileURL(fileURLToPath(new URL(path, import.meta.url))).href);
  const E = await at("../dist/index.js");
  const { simulateSettled } = await at("../dist/bot/simulate.js");
  const { killInReach, killsByAttack, opensAttack } = await at("../dist/bot/open-kill.js");
  const { replayRecord } = await at("../../server/dist/game-record.js");
  const { describeAnswer } = await at("./describe-answer.mjs");
  const { comboTable } = await at("./combo-table.mjs");
  const { clockOf } = await at("./bot-clock.mjs");
  const registry = E.createDefaultRegistry();
  const rows = [];
  let turns = 0;

  const living = (s, me) => s.turnOrder.filter((p) => p !== me && !s.players[p].hasLost);
  const say = (s, a) => describeAnswer(E, s, a, registry).replace(/^(Cast|Activate) /, "").slice(0, 60);

  /** The rest of the turn by v2 seats, `first` dispatched ahead of it. */
  const playTurn = (snap, me, first) => {
    const controllers = Object.fromEntries(
      snap.turnOrder.map((p) => [p, new E.EvalBotController(p, registry, { comboTable, ...clockOf(E, "work") })]),
    );
    const did = [];
    const act = controllers[me].act.bind(controllers[me]);
    controllers[me].act = (view) => {
      const action = act(view);
      if (["cast-spell", "activate-ability", "declare-attackers"].includes(action.type)) did.push(say(view.state, action));
      return action;
    };
    const game = E.Game.fromSnapshot(snap, { registry, controllers });
    const over = (s) => s.result.over || s.turn.number !== snap.turn.number;
    for (const action of first) {
      game.dispatch(action);
      game.advanceUntil((s) => over(s) || (s.awaiting === null && s.zones.shared.stack.length === 0 && s.priority.holder === me));
      if (over(game.state)) break;
    }
    game.advanceUntil((s) => over(s) || s.players[me].hasLost);
    const s = game.state;
    return { did, killed: living(snap, me).filter((p) => s.players[p].hasLost), won: s.result.over && s.result.winner === me };
  };

  /** Lines of up to three plays after which someone dies, the likeliest first. */
  const search = (snap, me) => {
    const now = killsByAttack(snap, registry, me);
    if (now.length > 0) return [{ line: [], text: [] }];
    const found = [];
    let left = nodes;
    let level = [{ state: snap, line: [], text: [] }];
    for (let depth = 0; depth < 3 && found.length === 0; depth += 1) {
      const next = [];
      for (const node of level) {
        const moves = E.Game.fromSnapshot(node.state, { registry, controllers: {} })
          .legalActions(me)
          .filter((o) => o.kind === "cast-spell" || (o.kind === "activate-ability" && o.manaAbility !== true))
          .flatMap((o) => {
            const ranked = E.candidateActions(o, me).map((a) => ({ a, rank: opensAttack(node.state, registry, a) ?? 9 }));
            return ranked.sort((x, y) => x.rank - y.rank).slice(0, 5);
          })
          .sort((x, y) => x.rank - y.rank);
        for (const { a, rank } of moves) {
          if (left <= 0 || found.length >= 3) return found;
          left -= 1;
          const made = simulateSettled(node.state, registry, me, a);
          if (made === null) continue;
          const entry = { state: made.state, line: [...node.line, a], text: [...node.text, say(node.state, a)], rank };
          const dies = living(snap, me).some((p) => made.state.players[p].hasLost) || killsByAttack(made.state, registry, me).length > 0;
          (dies ? found : next).push(entry);
        }
      }
      level = next.sort((x, y) => x.rank - y.rank).slice(0, 24);
    }
    return found;
  };

  for (const file of files) {
    const record = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
    if (record.version !== 1) continue;
    // The sample goes by the file's name, so a run asks the same turns again.
    let roll = 1 + [...file.replace(/^.*[\\/]/, "")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483646, 17);
    const picked = [];
    let last = 0;
    replayRecord(record, registry, {
      stop: (game) => {
        const s = game.state;
        const me = s.turnOrder[s.turn.activePlayerIndex];
        if (s.result.over || s.turn.number < 6 || s.turn.number === last || s.awaiting !== null) return false;
        if (s.turn.step !== "precombat-main" || s.zones.shared.stack.length > 0 || s.priority.holder !== me) return false;
        last = s.turn.number;
        roll = (roll * 48271) % 2147483647;
        if (roll / 2147483647 < rate) picked.push({ me, snap: { ...game.snapshot(), eventLog: [] } });
        return false;
      },
    });
    for (const { me, snap } of picked) {
      turns += 1;
      if (!killInReach(snap, registry, me)) continue;
      try {
        const lines = search(snap, me)
          .map((found) => ({ ...found, played: playTurn(snap, me, found.line) }))
          .sort((a, b) => b.played.killed.length - a.played.killed.length);
        const best = lines[0];
        if (best === undefined || best.played.killed.length === 0) continue;
        const own = playTurn(snap, me, []);
        const missed = own.killed.length < best.played.killed.length;
        rows.push({ file, turn: snap.turn.number, me, line: best.text, kills: best.played.killed, wins: best.played.won, won: own.won, missed, did: own.did });
        if (missed && saveTo !== null) {
          mkdirSync(saveTo, { recursive: true });
          writeFileSync(join(saveTo, `${file.replace(/^.*[\\/]/, "").replace(/\.json\.gz$/, "")}-t${snap.turn.number}.json`), E.jsonKeepingBlanks(snap));
        }
      } catch (error) {
        process.stderr.write(`${file} turn ${snap.turn.number}: ${String(error?.message ?? error).slice(0, 160)}\n`);
      }
    }
  }
  writeFileSync(out, JSON.stringify({ turns, rows }));
}
