// Moves the bot's own play says were wrong (2026-12-17): decisions sampled from whole games, each
// answered the bot's way and by its next-best moves, and every answer played on by v2 over the same
// reshuffled deals. No rule about what a misplay looks like: what does better over the deals is one.
//
//   npm run bot:regret -w engine -- --decks "A,B,C,D[;E,F,G,H]" [--seeds 1-2] [--each 20] [--deals 8] [--confirm 24]
//     [--turns 8] [--parallel 8] [--budget work:400] [--dist DIR] [--out DIR] [--only FILE.json[,FILE]] [--kinds move,attack]
//
// A sampled decision is a move at a main phase with the stack empty, or an attack. A move is judged against not
// making it (the bot asked again with that card's offers gone for the turn), and the best-scored moves of other cards;
// an attack against staying home and everything at each opponent. Each deal reshuffles our library and deals
// the others new hands, the same for every answer, and is played `--turns` turns on, the score at the end read as a
// chance of winning (a game won three turns sooner gains little). What does better by 1.5 standard errors is played again on `--confirm` fresh deals, since the best of several noisy
// answers always looks good; only those figures are reported. The verdict is v2's own play and evaluation: where
// both value something wrongly it says nothing, and a small gap is often the order of two plays.
// `--against JSON` keeps only the attacks a bot with those `EvalBotController` options would make otherwise, all of
// them, and plays its answer beside the usual one: a setting judged by win chance over many deals. With it every
// decision is confirmed, and the totals are printed.
// Positions are kept in `--out` (.scratch/regret), for `--only` to judge again on another build.
import { fork } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { availableParallelism, freemem } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { clockOf } from "./bot-clock.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const DIST = path.resolve(flag("dist", fileURLToPath(new URL("../dist", import.meta.url))));
const OUT = path.resolve(flag("out", fileURLToPath(new URL("../../.scratch/regret", import.meta.url))));
const EACH = Number(flag("each", "20")), DEALS = Number(flag("deals", "8")), CONFIRM = Number(flag("confirm", "24"));
const TURNS = Number(flag("turns", "8")), BUDGET = flag("budget", "work:400");
const KINDS = flag("kinds", "move,attack").split(",");
const AGAINST = flag("against", null);
/** A score as a chance of winning, fitted to 24 games of average decks (2026-12-17: 3,106 positions). */
const chanceOf = (score) => 1 / (1 + Math.exp(0.5 - score / 60));

const rng = (seed) => {
  let x = (Math.imul(seed + 1, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
};

const shuffled = (cards, roll) => {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
/** Our library in another order, and every other hand and library dealt again, whatever is pending. */
const redeal = (s, me, roll) => {
  for (const p of s.turnOrder) {
    const zones = s.zones.perPlayer[p], hand = p === me ? 0 : zones.hand.length;
    const pool = shuffled(p === me ? zones.library : [...zones.hand, ...zones.library], roll);
    if (p !== me) zones.hand = pool.slice(0, hand);
    zones.library = pool.slice(hand);
    for (const id of zones.hand) s.objects[id].zone = "hand";
    for (const id of zones.library) s.objects[id].zone = "library";
  }
  return s;
};

if (process.send !== undefined) await worker();
else await lead();

async function worker() {
  const E = await import(pathToFileURL(path.join(DIST, "index.js")).href);
  const { findDeck } = await import("./tool-decks.mjs");
  const { randomDeckNamed } = await import("./themed-decks.mjs");
  const { describeAnswer } = await import("./describe-answer.mjs");
  const registry = E.createDefaultRegistry();
  const seats = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
  const words = (s, a) => {
    try { return describeAnswer(E, s, a, registry); } catch { return JSON.stringify(a).slice(0, 160); }
  };
  const sourceOf = (a) => a.card ?? a.source ?? a.type;

  /** A game of v2 seats, and a sample of its decisions with the answers to try. */
  const play = ({ decks: names, seed }) => {
    const decks = names.map((n) => (n.startsWith("random:") ? randomDeckNamed(n) : findDeck(n)));
    const label = Object.fromEntries(seats.map((s, i) => [s, decks[i].name.replace(" (avg)", "")]));
    const roll = rng(seed * 101 + 7);
    const kept = { move: [], attack: [] }, met = { move: 0, attack: 0 };
    const quota = { move: KINDS.includes("attack") ? Math.ceil(EACH * 0.7) : EACH, attack: KINDS.includes("move") ? Math.floor(EACH * 0.3) : EACH };
    /** Every decision of a kind as likely to be kept as any other. */
    const sample = (kind, make) => {
      if (!KINDS.includes(kind)) return;
      met[kind] += 1;
      const at = kept[kind].length < quota[kind] ? kept[kind].length : Math.floor(roll() * met[kind]);
      if (at < quota[kind]) kept[kind][at] = make();
    };
    const controllers = Object.fromEntries(seats.map((seat) => {
      const bot = new E.EvalBotController(seat, registry, clockOf(E, "work"));
      const act = bot.act.bind(bot), score = bot.score.bind(bot);
      const asked = (options) => new E.EvalBotController(seat, registry, { ...clockOf(E, "work"), ...options });
      // Both asked only at attacks: one that saw the whole turn attacks otherwise now and then for that alone.
      const usual = AGAINST === null ? null : asked({}), other = AGAINST === null ? null : asked(JSON.parse(AGAINST));
      let scored = [];
      bot.score = (...a) => {
        const value = score(...a);
        scored.push([a[1], value]);
        return value;
      };
      bot.act = (view) => {
        scored = [];
        const answer = act(view);
        const s = view.state;
        const mine = s.turnOrder[s.turn.activePlayerIndex] === seat;
        const keep = (answers) => ({
          seat, deck: label[seat], turn: s.turn.number, step: s.turn.step, seed, decks: names,
          names: label, state: { ...structuredClone({ ...s, eventLog: [] }) }, answers,
        });
        if (!mine) return answer;
        if (answer.type === "declare-attackers") {
          const offer = view.legalActions().find((l) => l.kind === "declare-attackers");
          if (offer === undefined || offer.eligible.length === 0) return answer;
          if (other !== null) {
            const first = words(s, usual.act(view)), then = other.act(view);
            if (then.type === "declare-attackers" && first === words(s, answer) && words(s, then) !== first) {
              kept.attack.push(keep([answer, then].map((action) => ({ action, text: words(s, action) }))));
            }
            return answer;
          }
          sample("attack", () => {
            const ways = [{ action: answer }, { action: { type: "declare-attackers", player: seat, attackers: E.withRequiredAttackers([], offer) } }];
            for (const p of s.turnOrder) {
              const attackers = offer.eligible.filter((id) => (offer.defendersFor?.[id] ?? offer.defenders).includes(p)).map((attacker) => ({ attacker, defender: p }));
              if (attackers.length > 0) ways.push({ action: { type: "declare-attackers", player: seat, attackers: E.withRequiredAttackers(attackers, offer) } });
            }
            const seen = new Set();
            return keep(ways.map((w) => ({ ...w, text: words(s, w.action) })).filter((w) => !seen.has(w.text) && seen.add(w.text)));
          });
        } else if (s.awaiting === null && s.zones.shared.stack.length === 0 && /main/.test(s.turn.step)) {
          // Not a play off the top of the library: the reshuffle takes the card away.
          const offTop = (a) => s.objects[sourceOf(a)]?.zone === "library";
          if (offTop(answer)) return answer;
          const ranked = scored.filter(([a, v]) => v !== null && a.type !== "pass-priority" && !offTop(a)).sort((x, y) => y[1] - x[1]);
          if (ranked.length === 0) return answer;
          sample("move", () => {
            const ways = [{ action: answer, text: words(s, answer) }];
            const taken = new Set([sourceOf(answer)]);
            const passes = answer.type === "pass-priority";
            if (!passes) ways.push({ ban: sourceOf(answer), text: "not that" });
            for (const [a] of ranked) {
              if (ways.length >= 5) break;
              if (taken.has(sourceOf(a))) continue;
              taken.add(sourceOf(a));
              ways.push({ action: a, text: words(s, a) });
            }
            const aimed = ranked.find(([a]) => sourceOf(a) === sourceOf(answer) && JSON.stringify(a.targets) !== JSON.stringify(answer.targets) && words(s, a) !== ways[0].text);
            if (!passes && aimed !== undefined) ways.push({ action: aimed[0], text: words(s, aimed[0]) });
            return keep(ways);
          });
        }
        return answer;
      };
      return [seat, bot];
    }));
    const game = E.Game.create({
      seed, registry, controllers, mulligans: true, rules: E.COMMANDER_RULES,
      decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })),
    });
    const t0 = Date.now();
    game.advanceUntil((s) => s.result.over || s.turn.number > 100 || Date.now() - t0 > 8 * 60_000);
    const files = [...kept.move, ...kept.attack].map((k, i) => {
      const file = path.join(OUT, `${flag("tag", "g")}${names.map((n) => path.basename(n, ".json").slice(0, 4)).join("")}-${seed}-${i}.json`);
      writeFileSync(file, E.jsonKeepingBlanks(k));
      return { file, ways: k.answers.length };
    });
    return { turn: game.state.turn.number, files };
  };

  const positions = new Map();
  /** One answer of a kept decision played on over one deal. */
  const follow = ({ file, way, deal }) => {
    if (!positions.has(file)) {
      if (positions.size > 3) positions.clear();
      positions.set(file, E.parseKeepingBlanks(readFileSync(file, "utf8")));
    }
    const kept = positions.get(file), me = kept.seat, answer = kept.answers[way], from = kept.state.turn.number;
    const copy = structuredClone(kept.state);
    const start = redeal(copy, me, rng(deal * 7919 + 13));
    const controllers = Object.fromEntries(seats.map((p) => [p, new E.EvalBotController(p, registry, clockOf(E, BUDGET))]));
    if (answer.ban !== undefined) {
      const act = controllers[me].act.bind(controllers[me]);
      controllers[me].act = (view) => act(view.state.turn.number !== from ? view : { ...view, legalActions: (...q) => view.legalActions(...q).filter((l) => (l.card ?? l.source) !== answer.ban) });
    }
    const game = E.Game.fromSnapshot(start, { registry, controllers });
    if (answer.action !== undefined) game.dispatch(answer.action);
    const t0 = Date.now();
    game.advanceUntil((s) => s.result.over || s.players[me].hasLost || s.turn.number >= from + TURNS || Date.now() - t0 > 120_000);
    const z = game.state;
    if (z.players[me].hasLost) return { value: 0, score: -150 };
    if (z.result.over) return { value: 1, score: 150 };
    const score = E.evaluateState(z, registry, me, E.DEFAULT_WEIGHTS);
    return { value: chanceOf(score), score: Math.max(-150, Math.min(150, score)) };
  };
  process.on("message", (job) => {
    let answer;
    try { answer = job.kind === "play" ? play(job) : follow(job); } catch (e) { answer = { error: String(e.stack ?? e).slice(0, 300) }; }
    process.send({ id: job.id, answer });
  });
  process.send({ ready: true });
}

async function lead() {
  if (args.includes("--help") || (!args.includes("--decks") && !args.includes("--only"))) {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\nimport ")[0].replace(/^\/\/ ?/gm, ""));
    return;
  }
  mkdirSync(OUT, { recursive: true });
  const workers = Math.max(1, Number(flag("parallel", String(Math.min(8, availableParallelism() - 2, Math.floor(freemem() / 2 ** 30 / 2))))));
  const children = Array.from({ length: workers }, () => fork(fileURLToPath(import.meta.url), args, { execArgv: ["--max-old-space-size=3000"], windowsHide: true }));
  /** Jobs to the workers in order, each answered into its slot. */
  const run = async (jobs, done) => {
    let next = 0;
    await Promise.all(children.map((child) => new Promise((finish, fail) => {
      const give = () => {
        if (next >= jobs.length) { child.removeAllListeners("message"); child.removeAllListeners("exit"); finish(); return; }
        const id = next;
        next += 1;
        child.send({ ...jobs[id], id });
      };
      child.on("message", (m) => { if (m.ready) return; done(jobs[m.id], m.answer); give(); });
      child.on("exit", (code) => fail(new Error(`a worker stopped (${code})`)));
      give();
    })));
  };
  const started = Date.now(), since = () => `${Math.round((Date.now() - started) / 1000)} s`;
  let files = [];
  if (args.includes("--only")) files = flag("only", "").split(",").map((f) => path.resolve(OUT, f)).map((file) => ({ file, ways: JSON.parse(readFileSync(file, "utf8")).answers.length }));
  else {
    const [low, high = low] = flag("seeds", "1").split("-").map(Number);
    const games = flag("decks", "").split(";").flatMap((table) => Array.from({ length: high - low + 1 }, (_, i) => ({ kind: "play", decks: table.split(",").map((n) => n.trim()), seed: low + i })));
    await run(games, (job, a) => {
      if (a.error) console.log(`game ${job.decks.map((d) => path.basename(d, ".json")).join(", ")} seed ${job.seed}: ${a.error}`);
      else files.push(...a.files);
    });
    console.log(`${files.length} decisions kept from ${games.length} games, ${since()}`);
  }
  const values = new Map();
  let failed = 0;
  const judge = async (wanted, deals) => {
    const jobs = wanted.flatMap(({ file, ways }) => deals.flatMap((deal) => ways.map((way) => ({ kind: "follow", file, way, deal }))));
    let told = 0;
    await run(jobs, (job, a) => { told += 1; if (told % 200 === 0) console.log(`   ${told} of ${jobs.length} played, ${since()}`); if (a.error) { failed += 1; if (failed <= 3) console.log(`   ${path.basename(job.file)} #${job.way}: ${a.error}`); } else values.set(`${job.file}|${job.way}|${job.deal}`, a); });
  };
  /** The mean gain of an answer over the bot's, on the deals both were played. */
  const gain = (file, way, deals) => {
    const diffs = deals.flatMap((d) => {
      const a = values.get(`${file}|${way}|${d}`), b = values.get(`${file}|0|${d}`);
      return a && b ? [100 * (a.value - b.value)] : [];
    });
    const mean = diffs.reduce((n, x) => n + x, 0) / Math.max(1, diffs.length);
    const error = Math.sqrt(diffs.reduce((n, x) => n + (x - mean) ** 2, 0) / Math.max(1, diffs.length - 1) / Math.max(1, diffs.length));
    const points = deals.reduce((n, d) => n + (values.get(`${file}|${way}|${d}`)?.score ?? 0) - (values.get(`${file}|0|${d}`)?.score ?? 0), 0) / deals.length;
    return { mean, error, points, n: diffs.length, better: diffs.filter((x) => x > 1).length, worse: diffs.filter((x) => x < -1).length };
  };
  const first = Array.from({ length: DEALS }, (_, d) => d), again = Array.from({ length: CONFIRM }, (_, d) => 1000 + d);
  if (AGAINST === null) await judge(files.map((f) => ({ file: f.file, ways: Array.from({ length: f.ways }, (_, i) => i) })), first);
  const suspects = AGAINST !== null ? files.map(({ file }) => ({ file, ways: [0, 1] })) : files.flatMap(({ file, ways }) => {
    const good = Array.from({ length: ways - 1 }, (_, i) => i + 1).filter((way) => {
      const g = gain(file, way, first);
      return g.mean > 2 && g.mean > 1.5 * g.error;
    }).sort((a, b) => gain(file, b, first).mean - gain(file, a, first).mean).slice(0, 2);
    return good.length > 0 ? [{ file, ways: [0, ...good] }] : [];
  });
  console.log(`${suspects.length} of ${files.length} doubtful, ${since()}${failed > 0 ? `; ${failed} lines failed` : ""}`);
  await judge(suspects, again);
  const rows = suspects.flatMap(({ file, ways }) => ways.slice(1).map((way) => ({ file, way, ...gain(file, way, again) })))
    .sort((a, b) => b.mean - a.mean);
  for (const r of rows) {
    const kept = JSON.parse(readFileSync(r.file, "utf8"));
    const sure = r.mean > 2 * r.error && r.mean > 2;
    const line = `${sure ? "**" : "  "} ${r.mean >= 0 ? "+" : ""}${r.mean.toFixed(1)}% ± ${r.error.toFixed(1)}, ${r.points.toFixed(0)} points (${r.better} better, ${r.worse} worse of ${r.n}) ${path.basename(r.file)} t${kept.turn} ${kept.step}, ${kept.deck}: ${kept.answers[0].text.slice(0, 170)}  ->  ${kept.answers[r.way].text.slice(0, 170)}`;
    console.log(line);
    appendFileSync(path.join(OUT, "judged.jsonl"), `${JSON.stringify({ ...r, file: path.basename(r.file), sure, deck: kept.deck, turn: kept.turn, did: kept.answers[0].text, better_: kept.answers[r.way].text })}\n`);
  }
  if (AGAINST !== null && rows.length > 0) {
    const sum = rows.reduce((n, r) => n + r.mean, 0);
    console.log(`${rows.length} decisions, ${rows.filter((r) => r.mean > 0).length} better, ${rows.filter((r) => r.mean < 0).length} worse: ${(sum / rows.length).toFixed(1)}% each`);
  }
  console.log(`done, ${since()}`);
  for (const child of children) child.kill();
}
