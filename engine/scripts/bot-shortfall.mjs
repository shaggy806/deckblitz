// Where the quick bot falls short of the search (2026-12-30). Quick bots play whole games with real decks, and at a
// sample of their moves the full bot is asked the same question afresh: what its best move scored, and what the quick
// bot's did. Summed by what was done and what was better, the sorts of move it loses most by come out first, with the
// games to look at.
//
//   npm run bot:shortfall -w engine -- [--minutes 5] [--parallel 6] [--each 8] [--from 1] [--top 16] [--examples 3]
//     [--budget work] [--out .scratch/shortfall.ndjson] [--read] [--options]
//
// The quick bot is every player in the search's look-aheads, and its casts are what a search out of time plays, so a
// rule of its own that is wrong is in every score. `--each 8`: one move in eight is asked about, of those with anything
// but mana to do. A loss is cut off at 40 points, or one lost game hides everything else. `--read` sums up what `--out`
// holds and plays nothing.
//
// `--options` keeps instead every spell the quick bot would cast at its own choices between two or more, each with its
// score: what an ordering rule is fitted to and judged by (`src/bot/cast-order.ts`), on games it wasn't fitted to.
//
// Run it on a build of its own (`npm run build -w engine` first). A process takes 0.9 GB, and asks about 8 moves a second
// all told on six.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { clockOf } from "./bot-clock.mjs";
import { seatBot } from "./combo-table.mjs";
import { describeAnswer } from "./describe-answer.mjs";
import { runForks } from "./process-pool.mjs";
import { rng } from "./redeal.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, flag("out", ".scratch/shortfall.ndjson"));
const MINUTES = Number(flag("minutes", "5")), EACH = Number(flag("each", "8")), OPTIONS = args.includes("--options");
/** Points past which a loss is no more of one: about a game. */
const MOST = 40;

if (process.send !== undefined) await worker();
else await main();

async function worker() {
  const E = await import("../dist/index.js");
  const { LightActingController } = await import("../dist/bot/simulate.js");
  const { TOOL_DECKS } = await import("./tool-decks.mjs");
  const registry = E.createDefaultRegistry();
  const seats = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const words = (state, action) => describeAnswer(E, state, action, registry).slice(0, 200);

  /** The search asked what the quick bot was, with every score it gave. */
  const ask = (view, me) => {
    const seen = [];
    const onScore = (action, score) => {
      if (score !== null && Number.isFinite(score)) seen.push([action, score]);
    };
    E.invalidateComputedCache();
    seatBot(E, me, registry, { ...clockOf(E, flag("budget", "work")), onScore }).act(view);
    E.invalidateComputedCache();
    const of = (action) => {
      const scores = seen.filter(([a]) => same(a, action)).map(([, score]) => score);
      return scores.length === 0 ? null : +Math.max(...scores).toFixed(1);
    };
    return { seen, of, best: seen.length === 0 ? null : seen.reduce((a, b) => (b[1] > a[1] ? b : a)) };
  };

  process.on("message", ({ g, until }) => {
    const roll = rng(g * 9176 + 11);
    for (let i = 0; i < 5; i += 1) roll();
    const left = [...TOOL_DECKS];
    const decks = seats.map(() => left.splice(Math.floor(roll() * left.length), 1)[0]);
    const rows = [];
    let game = null;
    const watched = (bot, seat) => {
      const me = seats[seat], act = bot.act.bind(bot);
      bot.act = (view) => {
        const did = act(view), s = game.state;
        if (!did || Date.now() > until) return did;
        const own = s.turnOrder[s.turn.activePlayerIndex] === me;
        const row = { g, seat, deck: decks[seat].name, turn: s.turn.number, step: s.turn.step, own, life: s.players[me].life, did: words(s, did) };
        if (OPTIONS) {
          if (!own || s.awaiting !== null || s.zones.shared.stack.length > 0 || !s.turn.step.endsWith("combat-main") || did.type === "play-land") return did;
          const casts = view.legalActions().filter((o) => o.kind === "cast-spell" && registry.has(o.cardName) && bot.wouldCast(s, o));
          if (new Set(casts.map((o) => o.card)).size < 2) return did;
          const { of, best } = ask(view, me);
          if (best !== null) rows.push({ ...row, best: +best[1].toFixed(1), options: casts.map((o) => ({ card: o.cardName, zone: s.objects[o.card].zone, score: of(bot.toCastSpell(s, o)) })) });
          return did;
        }
        const something = view.legalActions().some((o) => o.kind !== "pass-priority" && !(o.kind === "activate-ability" && /^\{T\}: Add/.test(o.text)));
        if (!something || roll() > 1 / EACH) return did;
        const { of, best } = ask(view, me);
        const got = best === null ? null : of(did);
        if (got !== null) rows.push({ ...row, got, best: +best[1].toFixed(1), better: words(s, best[0]) });
        return did;
      };
      return bot;
    };
    let error;
    try {
      game = E.Game.create({
        seed: g, registry, mulligans: true, rules: E.COMMANDER_RULES,
        decks: decks.map((d, i) => ({ player: seats[i], commanders: d.commanders, cards: d.cards })),
        controllers: Object.fromEntries(seats.map((p, i) => [p, watched(new LightActingController(p, registry), i)])),
      });
      game.advanceUntil((s) => s.turn.number > 100 || Date.now() > until);
    } catch (e) {
      error = String(e?.message ?? e).slice(0, 200);
    }
    process.send({ rows, error });
  });
}

async function main() {
  if (!args.includes("--read")) {
    const until = Date.now() + MINUTES * 60_000, from = Number(flag("from", "1")), atOnce = Number(flag("parallel", "6"));
    // More games than there is time for: one begun past the end is over at once.
    const jobs = Array.from({ length: Math.ceil(MINUTES * atOnce * 4) }, (_, i) => ({ g: from + i, until }));
    await runForks({
      url: import.meta.url, heapMb: 2200, jobs, atOnce, timeoutMs: (MINUTES + 3) * 60_000,
      onEnd: ({ g }, { result, lost }) => {
        if (lost !== undefined || result.error !== undefined) console.log(`game ${g} stopped: ${lost ?? result.error}`);
        for (const row of result?.rows ?? []) appendFileSync(OUT, `${JSON.stringify(row)}\n`);
      },
    });
  }
  const rows = existsSync(OUT) ? readFileSync(OUT, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  if (OPTIONS) reportOptions(rows.filter((r) => r.options !== undefined && r.best > -4000));
  else report(rows.filter((r) => r.got !== undefined && r.best > -4000));
}

function mean(xs) {
  return xs.reduce((sum, x) => sum + x, 0) / Math.max(1, xs.length);
}

function lossOf(best, got) {
  return Math.min(MOST, Math.max(0, best - got));
}

/** What a move is, for summing up: its first word, and for an ability whether it is an equip or a planeswalker's. */
function sortOf(text) {
  const verb = text.split(/[ :—]/)[0].toLowerCase();
  if (verb !== "activate") return verb;
  return /: (Equip|Crew)\b/.exec(text)?.[1].toLowerCase() ?? (/: [+−-]?\d+:/.test(text) ? "planeswalker" : "ability");
}

function report(rows) {
  const by = new Map();
  for (const r of rows) {
    const key = `${r.own ? "own turn" : "another's turn"}, ${r.step}: ${sortOf(r.did)}, where ${sortOf(r.better)} was better`;
    by.set(key, [...(by.get(key) ?? []), { ...r, loss: lossOf(r.best, r.got) }]);
  }
  const sum = (list) => list.reduce((n, r) => n + r.loss, 0), all = sum([...by.values()].flat());
  console.log(`${rows.length} moves of ${new Set(rows.map((r) => r.g)).size} games asked about; the quick bot's is ${(all / Math.max(1, rows.length)).toFixed(1)} points short of the search's best on average`);
  for (const [key, list] of [...by].sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, Number(flag("top", "16")))) {
    if (sum(list) === 0) break;
    console.log(`${((100 * sum(list)) / all).toFixed(1).padStart(5)}%  ${String(list.length).padStart(4)} at ${(sum(list) / list.length).toFixed(1)}  ${key}`);
    for (const r of list.sort((a, b) => b.loss - a.loss).slice(0, Number(flag("examples", "3")))) {
      console.log(`          game ${r.g} turn ${r.turn}, ${r.deck.slice(0, 24)}: ${r.did.slice(0, 70)}  <  ${r.better.slice(0, 80)} (${Math.min(999, r.best - r.got).toFixed(0)})`);
    }
  }
}

function reportOptions(rows) {
  const choices = rows
    .map((r) => ({ ...r, options: r.options.filter((o) => o.score !== null) }))
    .filter((r) => r.options.length > 1)
    .map((r) => ({ ...r, top: Math.max(...r.options.map((o) => o.score)) }));
  const taken = choices.flatMap((r) => {
    const name = /^Cast (.+?)(?: →| \(|$)/.exec(r.did)?.[1], option = r.options.find((o) => o.card === name);
    return option === undefined ? [] : [lossOf(r.top, option.score)];
  });
  console.log(`${choices.length} choices between ${mean(choices.map((r) => r.options.length)).toFixed(1)} spells on average, of ${new Set(rows.map((r) => r.g)).size} games`);
  console.log(`  the quick bot's pick is ${mean(taken).toFixed(2)} points short of the best (${taken.length} choices), the best one ${((100 * taken.filter((x) => x <= 1).length) / Math.max(1, taken.length)).toFixed(0)}% of the time`);
  console.log(`  any of them, ${mean(choices.map((r) => mean(r.options.map((o) => lossOf(r.top, o.score))))).toFixed(2)}`);
}
