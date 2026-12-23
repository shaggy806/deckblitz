// What the bots spend removal on, and what came after: every seat v2 on the
// work clock, and every removal a seat aims at an opponent's permanent logged
// with when it was (the caster's own turn count), what the target was worth
// (`targetValue`: a Grizzly Bears 6, a 3/3 for three 9, a 4/4 for five 12),
// what else was there to take, what the caster held, and the best thing an
// opponent put down in the two rounds after, with whether the caster still
// had removal for it. The measurement behind `docs/plans/removal-policy-review.md`,
// and the before-and-after of any change to when removal is fired
// (`bot:judge --kind removal` says whether a changed decision was better;
// this says what the policy does over whole games).
//
//   npm run bot:removals -w engine -- --pools starter,upgraded,strong,casual --games 25    # play and log
//   npm run bot:removals -w engine -- --report [FILE] [--examples 12]                         # read it
//
// Flags: --pools (the bots' pools of those names, a pod of four by seed),
// --games N a pool (25), --parallel N (6, a process a game), --out FILE
// (resumable NDJSON, default .scratch/removals.ndjson), --max-turns N (80),
// --options JSON (`EvalBotOptions` for every seat: a setting's census, to
// set beside the defaults' on the same pools and seeds).
// It plays `dist/`: build first, and don't rebuild while it runs.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seatBot } from "./combo-table.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const MARK = "@@game ";
const DEFAULT_OUT = join(ROOT, ".scratch", "removals.ndjson");

if (args.includes("--report")) {
  report(flag("report", DEFAULT_OUT), Number(flag("examples", "12")));
} else if (!args.includes("--game")) {
  // --- The driver: a process a game. ---
  const pools = flag("pools", "starter,upgraded,strong").split(",");
  const games = Number(flag("games", "20"));
  const parallel = Number(flag("parallel", "6"));
  const out = flag("out", DEFAULT_OUT);
  mkdirSync(dirname(out), { recursive: true });
  const done = new Set(existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => { const g = JSON.parse(l); return `${g.pool}:${g.seed}`; }) : []);
  if (!existsSync(out)) writeFileSync(out, "");
  const queue = pools.flatMap((pool) => Array.from({ length: games }, (_, i) => ({ pool, seed: i + 1 }))).filter((j) => !done.has(`${j.pool}:${j.seed}`));
  const total = queue.length;
  let finished = 0;
  const started = Date.now();
  const next = () => {
    const job = queue.shift();
    if (job === undefined) return;
    const child = spawn(process.execPath, ["--max-old-space-size=3072", fileURLToPath(import.meta.url), "--game", "--pool", job.pool, "--seed", String(job.seed), "--options", flag("options", "{}")], { stdio: ["ignore", "pipe", "pipe"] });
    let text = "";
    let err = "";
    const timer = setTimeout(() => child.kill(), 20 * 60_000);
    child.stdout.on("data", (d) => (text += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("exit", (code) => {
      clearTimeout(timer);
      finished += 1;
      const line = text.split("\n").find((l) => l.startsWith(MARK));
      if (line !== undefined) {
        appendFileSync(out, `${line.slice(MARK.length)}\n`);
        const g = JSON.parse(line.slice(MARK.length));
        console.log(`${finished}/${total} ${job.pool} seed ${job.seed}: turn ${g.endedTurn}, ${g.removals.length} removals, ${Math.round((Date.now() - started) / 1000)} s`);
      } else console.log(`${finished}/${total} ${job.pool} seed ${job.seed}: no result (exit ${code}) ${err.split("\n").filter(Boolean).slice(-2).join(" | ").slice(0, 200)}`);
      next();
    });
  };
  for (let i = 0; i < parallel; i += 1) next();
} else {
  // --- One game. ---
  const E = await import("../dist/index.js");
  const { clockOf } = await import("./bot-clock.mjs");
  const poolName = flag("pool", "starter");
  const seed = Number(flag("seed", "1"));
  const POOLS = { starter: E.STARTER_DECKS, upgraded: E.UPGRADED_DECKS, strong: E.STRONG_DECKS, casual: E.CASUAL_DECKS };
  const pool = [...E.botPool(POOLS[poolName])];
  // Four decks for a seed: a shuffle of the pool by the seed, its first four.
  let a = (seed * 0x9e3779b1) >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const decks = pool.slice(0, 4);
  const seats = ["alice", "bob", "carol", "dave"].map(E.asPlayerId);
  const registry = E.createDefaultRegistry();
  const deckOf = Object.fromEntries(seats.map((s, i) => [s, decks[i].name]));
  const defOf = (name) => (registry.has(name) ? registry.get(name) : undefined);
  const isRem = (name) => { const def = defOf(name); return def !== undefined && E.isRemoval(def); };
  const handRemoval = (s, p) => (s.zones.perPlayer[p]?.hand ?? []).filter((id) => isRem(s.objects[id]?.cardName ?? "")).length;
  const valueOf = (s, id) => { try { return Number(E.targetValue(s, registry, { kind: "object", object: id }).toFixed(2)); } catch { return 0; } };
  const opposing = (s, me) => s.zones.shared.battlefield.filter((id) => { const o = s.objects[id]; if (o === undefined || o.controller === me || s.players[o.controller]?.hasLost !== false) return false; const def = defOf(o.cardName); return def === undefined || !def.types.includes("land"); });
  const ownTurns = (s, p) => { const seatsN = s.turnOrder.length; const round = Math.ceil(s.turn.number / seatsN); const offset = (s.turnOrder.indexOf(p) - s.turn.activePlayerIndex + seatsN) % seatsN; if (offset === 0) return round; return ((s.turn.number - 1) % seatsN) + offset >= seatsN ? round : Math.max(0, round - 1); };

  // What a source does to a permanent it targets, read off its definition.
  const REMOVES = new Set(["destroy", "exile", "return-to-hand", "gain-control", "damage", "sacrifice-target", "put-on-library", "put-on-bottom-of-library", "shuffle-into-library", "fight"]);
  const walk = (node, found) => {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, found));
    if (typeof node.kind === "string" && REMOVES.has(node.kind)) found.add(node.kind);
    for (const v of Object.values(node)) walk(v, found);
  };
  const kindsMemo = new Map();
  const removesWith = (name, part) => {
    const key = `${name}|${part}`;
    let kinds = kindsMemo.get(key);
    if (kinds === undefined) {
      const found = new Set();
      const def = defOf(name);
      if (def !== undefined) walk(part === "spell" ? [def.effect, def.castModal] : part === "ability" ? [def.activated] : [def.triggered], found);
      kinds = [...found];
      kindsMemo.set(key, kinds);
    }
    return kinds;
  };

  const removals = [];
  const watches = [];
  const controllers = {};
  const clock = clockOf({ LIVE_BOT_BUDGET_MS: E.LIVE_BOT_BUDGET_MS, workClock: E.workClock }, "work");
  for (const seat of seats) {
    const bot = seatBot(E, seat, registry, { ...clock, ...JSON.parse(flag("options", "{}")) });
    const act = bot.act.bind(bot);
    bot.act = (view) => {
      const action = act(view);
      const s = view.state;
      let source = null;
      let part = null;
      let how = null;
      if (action.type === "cast-spell") { source = s.objects[action.card]?.cardName ?? null; part = "spell"; how = "cast"; }
      else if (action.type === "activate-ability") { source = s.objects[action.source]?.cardName ?? null; part = "ability"; how = "ability"; }
      else if (action.type === "choose-targets" && s.awaiting?.source !== undefined) { source = s.objects[s.awaiting.source]?.cardName ?? null; part = "trigger"; how = "trigger"; }
      const targets = action.targets === undefined ? [] : [action.targets].flat(4).filter((t) => t !== null && t !== undefined && t.kind === "object");
      if (source === null || targets.length === 0) return action;
      const kinds = removesWith(source, part);
      if (kinds.length === 0) return action;
      const srcDef = defOf(source);
      for (const t of targets) {
        const o = s.objects[t.object];
        if (o === undefined || o.zone !== "battlefield" || o.controller === seat) continue;
        const def = defOf(o.cardName);
        if (def !== undefined && def.types.includes("land")) continue;
        const c = E.computeCharacteristics(s, registry, t.object);
        const others = opposing(s, seat).filter((id) => id !== t.object).map((id) => ({ id, name: s.objects[id].cardName, value: valueOf(s, id), commander: s.objects[id].isCommander === true }));
        const best = others.reduce((m, x) => (m === null || x.value > m.value ? x : m), null);
        const legal = view.legalActions();
        const otherCasts = legal.filter((l) => l.kind === "cast-spell" && l.card !== action.card && !isRem(l.cardName)).length;
        const record = {
          turn: s.turn.number,
          ownTurn: ownTurns(s, seat),
          step: s.turn.step,
          mine: s.turnOrder[s.turn.activePlayerIndex] === seat,
          stack: s.zones.shared.stack.length,
          by: deckOf[seat],
          seat,
          life: s.players[seat].life,
          hand: s.zones.perPlayer[seat].hand.length,
          removalInHand: handRemoval(s, seat),
          otherCasts,
          how,
          source,
          sourceTypes: srcDef?.types ?? [],
          kinds,
          target: o.cardName,
          of: deckOf[o.controller],
          token: o.isToken === true,
          commander: o.isCommander === true,
          types: c.types,
          power: c.power,
          toughness: c.toughness,
          abilities: def === undefined ? 0 : def.activated.length + def.triggered.length + def.static.length,
          value: valueOf(s, t.object),
          engine: Number(E.engineScore(s, registry, t.object).toFixed(2)),
          attackingMe: o.attacking === seat,
          attacking: o.attacking !== null && o.attacking !== undefined,
          opposingCount: others.length + 1,
          best: best === null ? null : { name: best.name, value: best.value, commander: best.commander },
          later: null,
          gone: null,
        };
        removals.push(record);
        watches.push({ record, seat, targetId: t.object, present: new Set(opposing(s, seat)), until: s.turn.number + 8 });
      }
      return action;
    };
    controllers[seat] = bot;
  }
  const game = E.Game.create({ seed, registry, controllers, mulligans: true, rules: E.COMMANDER_RULES, decks: seats.map((player, i) => ({ player, cards: decks[i].cards, commanders: decks[i].commanders })) });
  const maxTurns = Number(flag("max-turns", "80"));
  while (!game.state.result.over && game.state.turn.number <= maxTurns) {
    const turn = game.state.turn.number;
    game.advanceUntil((s) => s.result.over || s.turn.number !== turn);
    const s = game.state;
    for (const w of watches) {
      if (w.record.gone === null && s.turn.number > w.record.turn) w.record.gone = s.objects[w.targetId]?.zone !== "battlefield";
      if (s.turn.number > w.until || s.players[w.seat].hasLost) continue;
      for (const id of opposing(s, w.seat)) {
        if (w.present.has(id)) continue;
        w.present.add(id);
        if (s.objects[id].isToken === true) continue;
        const value = valueOf(s, id);
        if (w.record.later === null || value > w.record.later.value) {
          w.record.later = { name: s.objects[id].cardName, value, turn: s.turn.number, commander: s.objects[id].isCommander === true, removalThen: handRemoval(s, w.seat) };
        }
      }
    }
  }
  const result = game.state.result;
  console.log(`${MARK}${JSON.stringify({ seed, pool: poolName, decks: decks.map((d) => d.name), winner: result.winner != null ? deckOf[result.winner] : null, endedTurn: game.state.turn.number, unused: Object.fromEntries(seats.map((p) => [deckOf[p], handRemoval(game.state, p)])), removals })}`);
  process.exit(0);
}

/** The report: when removal is spent, on what, and what came after. */
function report(file, examples) {
  const games = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const all = games.flatMap((g) => g.removals.map((r) => ({ ...r, pool: g.pool, seed: g.seed })));
  const pct = (n, d) => (d === 0 ? "-" : `${((100 * n) / d).toFixed(0)}%`);
  const count = (list, f) => list.filter(f).length;
  const q = (list, p) => { if (list.length === 0) return NaN; const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const spell = (r) => r.how === "cast" && (r.sourceTypes.includes("instant") || r.sourceTypes.includes("sorcery"));
  const creature = (r) => r.types.includes("creature");
  const hard = (r) => r.kinds.some((k) => ["destroy", "exile", "return-to-hand", "gain-control", "sacrifice-target", "put-on-library", "put-on-bottom-of-library", "shuffle-into-library"].includes(k));

  console.log(`${games.length} games (${[...new Set(games.map((g) => g.pool))].map((p) => `${p} ${count(games, (g) => g.pool === p)}`).join(", ")}), ${all.length} removals aimed at opponents' permanents: ${(all.length / games.length).toFixed(1)} a game, ${(all.length / games.length / 4).toFixed(2)} a seat`);
  console.log(`  by a spell (instant or sorcery) ${count(all, spell)}, another cast (a creature or permanent's own) ${count(all, (r) => r.how === "cast" && !spell(r))}, an activated ability ${count(all, (r) => r.how === "ability")}, a trigger's target ${count(all, (r) => r.how === "trigger")}`);

  const S = all.filter(spell);
  console.log(`\n== Removal spells: ${S.length} (${(S.length / games.length).toFixed(1)} a game, ${(S.length / games.length / 4).toFixed(2)} a seat) ==`);
  const band = (r) => (r.ownTurn <= 3 ? "turns 1-3" : r.ownTurn <= 6 ? "turns 4-6" : r.ownTurn <= 9 ? "turns 7-9" : "turn 10+");
  for (const b of ["turns 1-3", "turns 4-6", "turns 7-9", "turn 10+"]) {
    const L = S.filter((r) => band(r) === b);
    console.log(`  caster's own ${b.padEnd(10)} ${String(L.length).padStart(4)} (${pct(L.length, S.length)})  at a commander ${pct(count(L, (r) => r.commander), L.length)}, a token ${pct(count(L, (r) => r.token), L.length)}, a noncreature ${pct(count(L, (r) => !creature(r)), L.length)}; median target value ${q(L.filter((r) => creature(r) && !r.commander).map((r) => r.value), 0.5)}`);
  }
  console.log(`  what it hit: a commander ${pct(count(S, (r) => r.commander), S.length)}, another creature card ${pct(count(S, (r) => creature(r) && !r.commander && !r.token), S.length)}, a creature token ${pct(count(S, (r) => creature(r) && r.token), S.length)}, an artifact ${pct(count(S, (r) => !creature(r) && r.types.includes("artifact")), S.length)}, an enchantment ${pct(count(S, (r) => !creature(r) && r.types.includes("enchantment")), S.length)}, a planeswalker ${pct(count(S, (r) => r.types.includes("planeswalker")), S.length)}`);

  const C = S.filter((r) => creature(r) && !r.commander);
  console.log(`\n== At a creature that isn't a commander: ${C.length} ==`);
  console.log(`  value (a Grizzly Bears 6, a 3/3 for three 9, a 4/4 for five 12, a Serra Angel 14.5): quartiles ${q(C.map((r) => r.value), 0.25)} / ${q(C.map((r) => r.value), 0.5)} / ${q(C.map((r) => r.value), 0.75)}`);
  for (const [lo, hi] of [[0, 6], [6, 9], [9, 12], [12, 16], [16, 999]]) {
    const L = C.filter((r) => r.value >= lo && r.value < hi);
    console.log(`    value ${String(lo).padStart(2)}${hi === 999 ? "+   " : `-${String(hi).padEnd(3)}`} ${String(L.length).padStart(4)} (${pct(L.length, C.length)})  with an engine score ${pct(count(L, (r) => r.engine >= 0.5), L.length)}, attacking the caster ${pct(count(L, (r) => r.attackingMe), L.length)}, no ability of its own ${pct(count(L, (r) => r.abilities === 0), L.length)}`);
  }
  console.log(`  attacking the caster as it was cast: ${pct(count(C, (r) => r.attackingMe), C.length)}; on the caster's own turn ${pct(count(C, (r) => r.mine), C.length)} (an instant among them ${pct(count(C, (r) => r.mine && r.sourceTypes.includes("instant")), count(C, (r) => r.sourceTypes.includes("instant")))} of instants)`);
  console.log(`  the caster held: that one removal only ${pct(count(C, (r) => r.removalInHand <= 1), C.length)}; nothing else it could cast then ${pct(count(C, (r) => r.otherCasts === 0), C.length)}`);
  const notBest = C.filter((r) => r.best !== null && r.best.value >= r.value + 4);
  console.log(`  something worth at least 4 more was there to take: ${pct(notBest.length, C.length)} (a commander in ${pct(count(notBest, (r) => r.best.commander), notBest.length)} of those)`);

  // What came after: a new opposing permanent in the next two rounds, and whether the caster still held removal for it.
  const regret = (r, gap) => r.later !== null && r.later.value >= r.value + gap && r.later.removalThen === 0;
  for (const gap of [4, 8]) {
    console.log(`  within two rounds something worth at least ${gap} more came down and the caster had no removal for it: ${pct(count(C, (r) => regret(r, gap)), C.length)} (of those under value 9: ${pct(count(C.filter((r) => r.value < 9), (r) => regret(r, gap)), count(C, (r) => r.value < 9))}; 9 to 12: ${pct(count(C.filter((r) => r.value >= 9 && r.value < 12), (r) => regret(r, gap)), count(C, (r) => r.value >= 9 && r.value < 12))}; 12 and over: ${pct(count(C.filter((r) => r.value >= 12), (r) => regret(r, gap)), count(C, (r) => r.value >= 12))})`);
  }

  const K = S.filter((r) => r.commander);
  console.log(`\n== At a commander: ${K.length} ==`);
  console.log(`  value quartiles ${q(K.map((r) => r.value), 0.25)} / ${q(K.map((r) => r.value), 0.5)} / ${q(K.map((r) => r.value), 0.75)}; with a creature that isn't one worth at least as much there: ${pct(count(K, (r) => r.best !== null && !r.best.commander && r.best.value >= r.value), K.length)}; caster's own turns 1-6: ${pct(count(K, (r) => r.ownTurn <= 6), K.length)}`);

  const N = S.filter((r) => !creature(r));
  console.log(`\n== At a noncreature permanent: ${N.length} ==`);
  const top = new Map();
  for (const r of N) top.set(r.target, (top.get(r.target) ?? 0) + 1);
  console.log(`  most hit: ${[...top].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, c]) => `${n} ${c}`).join(", ")}`);
  console.log(`  caster's own turns 1-3: ${pct(count(N, (r) => r.ownTurn <= 3), N.length)}; value quartiles ${q(N.map((r) => r.value), 0.25)} / ${q(N.map((r) => r.value), 0.5)} / ${q(N.map((r) => r.value), 0.75)}`);

  const unused = games.flatMap((g) => Object.values(g.unused));
  console.log(`\nRemoval still in hand as the game ended: ${(unused.reduce((a, b) => a + b, 0) / unused.length).toFixed(2)} a seat`);

  const line = (r) => `  ${r.pool} ${r.seed} t${r.turn} (own ${r.ownTurn}, ${r.mine ? "own" : "their"} ${r.step}) ${r.by}: ${r.source} -> ${r.target} ${r.power}/${r.toughness} val ${r.value} eng ${r.engine}${r.attackingMe ? " ATTACKING IT" : ""} | best other ${r.best ? `${r.best.name} ${r.best.value}` : "-"} | life ${r.life}, hand ${r.hand}, removal ${r.removalInHand}, other casts ${r.otherCasts} | later ${r.later ? `${r.later.name} ${r.later.value} (removal then ${r.later.removalThen})` : "-"}`;
  console.log(`\n== The ${examples} cheapest creatures a removal spell went at (not a commander, not attacking the caster) ==`);
  for (const r of C.filter((x) => !x.attackingMe).sort((a, b) => a.value - b.value).slice(0, examples)) console.log(line(r));
  console.log(`\n== ${examples} where something far better came down next and there was no removal for it ==`);
  for (const r of C.filter((x) => regret(x, 8)).sort((a, b) => b.later.value - b.value - (a.later.value - a.value)).slice(0, examples)) console.log(line(r));
}
