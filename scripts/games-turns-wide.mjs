// `games:turns -- wide REF`: what a bot change does to turns out of every kept game, whoever played them (2026-12-31).
//
//   npm run games:turns -- wide origin/main [6] [3] [6] [600] [2]     # REF, processes, turns a game, deals, games, sample
//
// Each kept game is replayed and a few of its turns taken, from round 3 on, any seat's. Each is played by this build's
// bots (`engine/dist`: don't rebuild it meanwhile) and by REF's from the same board, hand and draws. Those that come out
// differently are played by both again over fresh deals: every library and the other hands dealt anew *before* the turn,
// then the turn and the round after it, scored as a chance of winning by REF's evaluation for both.
//
// `onward` plays the turns people took that the bot saw otherwise, each once with the cards it had, and deals anew only
// after it: a lucky draw in the turn itself counts the same in every deal (7CXGM-1 turn 20 read -45 where -13 was true).
// About 0.7 turns a second on six processes, each with both builds in memory (2.5 GB): 2,000 in 45 minutes, and the
// sums so far are printed each minute. A change that is about a few cards moves one turn in a hundred, and this finds
// the ones it moved by mistake. Another `sample` is other turns, for a second look after a fix.
import { fork } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const WIDE = ".scratch/turns/wide";
const CLOCK = "work:500";
const FIRST_ROUND = 3;

const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / Math.max(1, xs.length);
const error = (xs) => 1.96 * Math.sqrt(xs.reduce((sum, x) => sum + (x - mean(xs)) ** 2, 0) / Math.max(1, xs.length - 1) / Math.max(1, xs.length));
const points = (x) => `${x < 0 ? "" : "+"}${(100 * x).toFixed(1)}`;

/** Hands the games out, then the deals of the turns that differ, and sums up. */
export async function wide([ref = "origin/main", processes = "6", perGame = "3", deals = "6", games = "Infinity", sample = "1"]) {
  const { baselineDist } = await import("../engine/scripts/baseline-build.mjs");
  const { rng, shuffled } = await import("../engine/scripts/redeal.mjs");
  const { dist, sha } = baselineDist(ref);
  rmSync(WIDE, { recursive: true, force: true });
  mkdirSync(WIDE, { recursive: true });
  const days = readdirSync("games").filter((day) => /^\d{4}-/.test(day)).sort();
  const files = days.flatMap((day) => readdirSync(join("games", day)).filter((file) => file.endsWith(".json.gz")).sort().map((file) => join("games", day, file)));
  const jobs = shuffled(files, rng(Number(sample))).slice(0, Number(games)).map((file) => ({ file, take: Number(perGame), sample: Number(sample) }));
  const began = Date.now();
  const moved = new Map();
  let turns = 0, said = 0;
  console.log(`${jobs.length} games, ${perGame} turns of each, this build against ${ref} (${sha}), ${processes} at once`);
  const heard = (message) => {
    if (message.note !== undefined) console.log(`   ${message.note}`);
    turns += message.turns ?? 0;
    for (const turn of message.differ ?? []) {
      moved.set(turn.id, { ...turn, by: [] });
      // Ahead of the games still to come: a fault shows early.
      for (let deal = 0; deal < Number(deals); deal += 2) jobs.unshift({ turn: turn.id, deals: [deal, deal + 1].filter((d) => d < Number(deals)) });
    }
    if (message.dealt !== undefined) moved.get(message.dealt.id).by.push(...message.dealt.by);
    if (Date.now() - said < 60_000) return;
    said = Date.now();
    const done = [...moved.values()].filter(({ by }) => by.length === Number(deals)).map(({ by }) => mean(by));
    console.log(`   ${turns} turns, ${moved.size} differ, ${done.length} played over: ${points(mean(done))} each (${jobs.length} jobs left, ${Math.round((said - began) / 1000)} s)`);
  };
  await Promise.all(Array.from({ length: Number(processes) }, () => new Promise((ended) => {
    const child = fork(fileURLToPath(import.meta.url), [dist], { execArgv: ["--max-old-space-size=3000"], windowsHide: true });
    let held = null;
    const next = () => {
      held = jobs.shift() ?? null;
      if (held === null) child.disconnect();
      else child.send(held);
    };
    child.on("message", (message) => {
      heard(message);
      next();
    });
    child.on("exit", (code) => {
      if (held !== null) console.log(`   a process stopped (${code}) with ${JSON.stringify(held)}: left out`);
      ended();
    });
  })));
  const rows = [...moved.values()].filter(({ by }) => by.length > 0).sort((a, b) => mean(a.by) - mean(b.by));
  for (const { id, was, now, by } of rows) {
    let same = 0;
    while (same < was.length && was[same] === now[same]) same += 1;
    const from = (did) => did.slice(same, same + 5).map((move) => move.slice(0, 80)).join(" | ") || "nothing more";
    console.log(`${id}: ${points(mean(by))} ± ${(100 * error(by)).toFixed(1)}\n   was ${from(was)}\n   now ${from(now)}`);
  }
  const each = rows.map(({ by }) => mean(by));
  console.log(`${turns} turns, ${moved.size} played differently, in ${Math.round((Date.now() - began) / 1000)} s`);
  console.log(`   ${points(mean(each))} ± ${(100 * error(each)).toFixed(1)} points of win chance each, ${each.filter((x) => x > 0.01).length} better, ${each.filter((x) => x < -0.01).length} worse`);
}

/** One of its processes: the turns of a game on both builds, or some deals of a turn that differs. */
async function part(dist) {
  try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* as it is */ }
  const build = (E) => ({ E, registry: E.createDefaultRegistry() });
  const now = build(await import("../engine/dist/index.js"));
  const was = build(await import(pathToFileURL(join(dist, "index.js")).href));
  const { replayRecord } = await import("../server/dist/game-record.js");
  const { clockOf } = await import("../engine/scripts/bot-clock.mjs");
  const { seatBot } = await import("../engine/scripts/combo-table.mjs");
  const { describeAnswer } = await import("../engine/scripts/describe-answer.mjs");
  const { chanceOf, redeal, rng } = await import("../engine/scripts/redeal.mjs");

  /** `me`'s turn from `state` as that build's bots play it: what `me` does, or with `on` the chance of winning a round later. */
  const played = ({ E, registry }, state, me, on) => {
    const { number } = state.turn;
    const controllers = Object.fromEntries(state.turnOrder.map((player) => [player, seatBot(E, player, registry, clockOf(E, CLOCK))]));
    const did = [];
    const act = controllers[me].act.bind(controllers[me]);
    controllers[me].act = (view) => {
      const action = act(view);
      if (view.state.turn.number === number && action.type !== "pass-priority") did.push(describeAnswer(E, view.state, action, registry).replace(/\s+/g, " ").slice(0, 160));
      return action;
    };
    const game = E.Game.fromSnapshot(structuredClone(state), { registry, controllers });
    game.advanceUntil((s) => s.result.over || s.turn.number > number);
    if (!on) return did;
    game.advanceUntil((s) => s.result.over || s.players[me].hasLost || s.turnOrder[s.turn.activePlayerIndex] === me);
    // By REF's evaluation, whichever bots played it: a change to the evaluation doesn't mark its own work.
    return chanceOf(was.E.evaluateState(game.state, was.registry, me, was.E.DEFAULT_WEIGHTS));
  };

  const gameTurns = ({ file, take, sample }) => {
    const record = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
    const states = [];
    let last = -1;
    const stop = ({ state }) => {
      const { turn, turnOrder, priority, awaiting, zones } = state;
      const opens = turn.step === "precombat-main" && awaiting === null && zones.shared.stack.length === 0 && priority.holder === turnOrder[turn.activePlayerIndex];
      if (!opens || turn.number === last) return false;
      last = turn.number;
      if (last > (FIRST_ROUND - 1) * turnOrder.length) states.push(structuredClone({ ...state, eventLog: [] }));
      return false;
    };
    try { replayRecord(record, now.registry, { stop }); } catch { /* as far as today's engine plays it */ }
    const roll = rng(file.length + states.length + 7919 * (sample - 1));
    const differ = [];
    let turns = 0;
    for (; turns < take && states.length > 0; turns += 1) {
      const [state] = states.splice(Math.floor(roll() * states.length), 1);
      const me = state.turnOrder[state.turn.activePlayerIndex];
      const [before, after] = [was, now].map((side) => played(side, state, me, false));
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      const id = `${basename(file).split("-").slice(0, 2).join("-")}-t${state.turn.number}`;
      writeFileSync(join(WIDE, `${id}.json`), now.E.jsonKeepingBlanks({ me, state }));
      differ.push({ id, was: before, now: after });
    }
    return { turns, differ };
  };

  const dealt = ({ turn, deals }) => {
    const { me, state } = now.E.parseKeepingBlanks(readFileSync(join(WIDE, `${turn}.json`), "utf8"));
    const by = deals.map((deal) => {
      const [before, after] = [was, now].map((side) => played(side, redeal(structuredClone(state), me, rng(deal * 977 + 13)), me, true));
      return after - before;
    });
    return { dealt: { id: turn, by } };
  };

  process.on("message", (job) => {
    let message;
    try { message = job.file === undefined ? dealt(job) : gameTurns(job); } catch (error) { message = { note: `${job.file ?? job.turn} stopped: ${String(error).slice(0, 120)}` }; }
    process.send(message);
  });
  process.send({ note: undefined });
}

if (process.send !== undefined && process.argv[1] === fileURLToPath(import.meta.url)) await part(process.argv[2]);
