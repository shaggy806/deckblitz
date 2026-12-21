#!/usr/bin/env node
// A person's turns in the kept games beside what today's bot would do with them, for agents to judge (2026-12-17).
// Every game is replayed; at each of a person's turns the bot plays the same turn from the same board, hand and
// draws, and a turn the two play differently is kept with both. Nothing is played out past the turn, so all 524 games
// on the PC take about ten minutes on six cores, where playing 41 decisions out took 96 on nine.
//
//   npm run games:turns -- extract games/2026-12-1*/*.json.gz            # into .scratch/turns/cases, a file a turn
//   npm run games:turns -- batch 9                                       # blind batches for nine agents, with card texts
//   npm run games:turns -- report                                        # their verdicts unblinded
//   npm run games:turns -- again 0 10                                    # after a bot change: a tenth of the turns again
//   npm run games:turns -- compare                                       # ... what each ends on, old build against new
//
// `again` and `compare` need no agents: the same boards, hands and draws, scored where the turn ends, and a turn the change
// doesn't touch comes out the same to the last digit (2026-12-21: 714 of 715, and the 18 that moved said what the change
// was worth in six minutes). A case whose person's line scores far better than the bot's is one the search never found.
//
// `batch N` writes `.scratch/turns/judge/cases<i>.md` (turn A and turn B in random order, unlabelled; `key.json` says
// which was the person's) and `cards<i>.md` (Oracle text). An agent writes `out<i>.jsonl`, a line a case:
// {"id","better":"A"|"B"|"even","by":0-3,"why","kind"}. Read the strong ones yourself before changing anything: what an
// opponent did in answer isn't in the lists, so "a pump wasted" was the bot saving its commander from a removal spell,
// and of the first run's 56 clear calls against the bot about one in ten was a fault.
//
// Extract over several processes by giving each some of the files. Needs `engine/dist` and `server/dist` built.
import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { createInterface } from "node:readline";
import { gunzipSync } from "node:zlib";

const CASES = ".scratch/turns/cases", JUDGE = ".scratch/turns/judge", AGAIN = ".scratch/turns/again-";
const [mode, ...rest] = process.argv.slice(2);
if (mode === "extract") await extract();
else if (mode === "batch") await batch();
else if (mode === "report") report();
else if (mode === "again") await again();
else if (mode === "compare") compare();
else console.log("usage: npm run games:turns -- extract FILE... | batch N | report | again SHARD SHARDS | compare");

/** Every saved turn once more with this build's bot (`engine/dist`), into `.scratch/turns/again-<shard>.jsonl`. */
async function again() {
const E = await import(`../engine/dist/index.js`); const { clockOf } = await import(`../engine/scripts/bot-clock.mjs`); const { describeAnswer } = await import(`../engine/scripts/describe-answer.mjs`);
const reg = E.createDefaultRegistry(), shard = Number(rest[0] ?? 0), shards = Number(rest[1] ?? 1), out = `${AGAIN}${shard}.jsonl`; writeFileSync(out, "");
for (const f of readdirSync(CASES).filter((_, i) => i % shards === shard)) {
  let c; try { c = JSON.parse(readFileSync(`${CASES}/${f}`, "utf8")); } catch { continue; }
  const seats = Object.fromEntries(c.state.turnOrder.map((p) => [p, new E.EvalBotController(p, reg, clockOf(E, "work:700"))])); const did = [], me = seats[c.me], act = me.act.bind(me);
  me.act = (view) => { const a = act(view); if (view.state.turn.number === c.turn && a.type !== "pass-priority") did.push(describeAnswer(E, view.state, a, reg).replace(/\s+/g, " ").slice(0, 190)); return a; };
  let now = null; try { const g = E.Game.fromSnapshot(structuredClone(c.state), { registry: reg, controllers: seats }); g.advanceUntil((s) => s.result.over || s.turn.number > c.turn); now = E.evaluateState(g.state, reg, c.me, E.DEFAULT_WEIGHTS); } catch (error) { did.push(`stopped: ${String(error).slice(0, 80)}`); }
  appendFileSync(out, `${JSON.stringify({ id: c.id, round: c.round, was: c.botScore, now, person: c.personScore, bot: c.bot, did })}\n`);
}
}

function compare() {
const rows = readdirSync(dirname(AGAIN)).filter((f) => /^again-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(`${dirname(AGAIN)}/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))).filter((r) => r.now !== null && Math.abs(r.was) < 1e5 && Math.abs(r.now) < 1e5).map((r) => ({ ...r, by: r.now - r.was }));
const moved = rows.filter((r) => Math.abs(r.by) > 1), mean = moved.reduce((n, r) => n + r.by, 0) / Math.max(1, moved.length), spread = Math.sqrt(moved.reduce((n, r) => n + (r.by - mean) ** 2, 0)) / Math.max(1, moved.length);
console.log(`${rows.length} turns: ${moved.length} come out differently, ${moved.filter((r) => r.by > 0).length} better and ${moved.filter((r) => r.by < 0).length} worse, ${mean.toFixed(1)} ± ${spread.toFixed(1)} each`);
for (const r of moved.sort((a, b) => a.by - b.by)) console.log(`${r.by > 0 ? "+" : ""}${r.by.toFixed(1)} ${r.id} (round ${r.round})\n   was ${r.bot.join(" | ").slice(0, 260)}\n   now ${r.did.join(" | ").slice(0, 260)}`);
}

async function extract() {
const E = await import(`../engine/dist/index.js`); const { replayRecord } = await import(`../server/dist/game-record.js`);
const { clockOf } = await import(`../engine/scripts/bot-clock.mjs`); const { describeAnswer } = await import(`../engine/scripts/describe-answer.mjs`);
const reg = E.createDefaultRegistry(); const OUT = CASES, files = rest; mkdirSync(OUT, { recursive: true });
const words = (s, a) => { try { return describeAnswer(E, s, a, reg).replace(/\s*\n\s*/g, " ").slice(0, 420); } catch { return JSON.stringify(a).slice(0, 120); } };
const actionOf = (i) => (i?.input?.kind === "action" ? i.input.action : i?.input);
const score = (s, me) => E.evaluateState(s, reg, me, E.DEFAULT_WEIGHTS);
const quiet = (s, a) => { if (a.type === "pass-priority") return true; if (a.type !== "activate-ability") return false; const d = s.objects[a.source]; const ab = reg.has(d?.cardName) ? reg.get(d.cardName).activated?.[a.abilityIndex] : undefined; return d === undefined || (ab !== undefined && /: Add /.test(ab.text ?? "") && !/Draw|create/i.test(ab.text ?? "")); };
const keyOf = (s, a) => (a.type === "declare-attackers" ? `attack:${a.attackers.map((x) => `${s.objects[x.attacker]?.cardName}>${x.defender}`).sort().join(",")}` : a.card ?? a.source ? `${a.type}:${s.objects[a.card ?? a.source]?.cardName}` : null);
const board = (s, me, names) => { const L = []; for (const p of s.turnOrder) { const pl = s.players[p]; if (pl.hasLost) { L.push(`${names[p]}: OUT`); continue; } const c = (i) => E.computeCharacteristics(s, reg, i); const mine = s.zones.shared.battlefield.filter((i) => s.objects[i].controller === p); const n = (i) => { const o = s.objects[i], x = c(i); const ct = Object.entries(o.counters ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${k}`).join(","); const on = o.attachedTo ? ` on ${s.objects[o.attachedTo]?.cardName ?? "?"}` : ""; return `${o.cardName}${x.types.includes("creature") ? ` ${x.power}/${x.toughness}` : ""}${o.stackCount > 1 ? ` x${o.stackCount}` : ""}${ct ? ` {${ct}}` : ""}${on}${o.tapped ? " tapped" : ""}${x.types.includes("creature") && o.summoningSick ? " new" : ""}`; }; const land = mine.filter((i) => c(i).types.includes("land") && !c(i).types.includes("creature")); const cz = Object.values(s.objects).filter((o) => o.isCommander && o.owner === p && o.zone === "command").map((o) => `${o.cardName} (cast ${pl.commanderCastCounts?.[o.cardName] ?? 0}x)`);
  L.push(`${p === me ? "ME " : ""}${names[p]}: life ${pl.life}, hand ${s.zones.perPlayer[p].hand.length}, lands ${land.length} (${land.filter((i) => !s.objects[i].tapped).length} untapped)${cz.length ? `, command zone: ${cz.join(", ")}` : ""}`); const rest = mine.filter((i) => !land.includes(i)).map(n); L.push(`   board: ${rest.join("; ").slice(0, 1100) || "-"}`);
  if (p === me) { L.push(`   hand: ${s.zones.perPlayer[p].hand.map((i) => s.objects[i].cardName).join("; ")}`); L.push(`   lands: ${land.map((i) => s.objects[i].cardName + (s.objects[i].tapped ? " T" : "")).join("; ")}`); L.push(`   graveyard: ${s.zones.perPlayer[p].graveyard.map((i) => s.objects[i].cardName).join("; ").slice(0, 400)}`); } } return L.join("\n"); };
for (const file of files) {
  let record; try { record = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")); } catch { continue; }
  const tag = basename(file).split("-").slice(0, 2).join("-"); const names = Object.fromEntries(record.config.decks.map((d) => [d.player, `${(d.commanders ?? []).join("+") || d.player} (${d.player})`]));
  if (record.seats.every((s) => s.bot)) continue;
  let open = null, turns = 0, kept = 0; const t0 = Date.now();
  const close = (s) => { const o = open; open = null; if (o === null) return; turns += 1; if (o.did.length === 0) { /* an empty turn counts: the bot may do something */ }
    const seats = Object.fromEntries(o.state.turnOrder.map((p) => [p, new E.EvalBotController(p, reg, clockOf(E, "work:700"))])); const did = [], keys = []; const act = seats[o.me].act.bind(seats[o.me]); seats[o.me].act = (v) => { const x = act(v); if (v.state.turn.number === o.turn && !quiet(v.state, x)) { did.push(words(v.state, x)); const k = keyOf(v.state, x); if (k) keys.push(k); } return x; };
    let end; try { const g = E.Game.fromSnapshot(structuredClone(o.state), { registry: reg, controllers: seats }); g.advanceUntil((z) => z.result.over || z.turn.number > o.turn); end = g.state; } catch { return; }
    const a = new Set(o.keys.filter((k) => !k.startsWith("play-land"))), b = new Set(keys.filter((k) => !k.startsWith("play-land"))); if (a.size === b.size && [...a].every((k) => b.has(k))) return;
    const person = score(s, o.me), bot = score(end, o.me); const id = `${tag}-t${o.turn}`; kept += 1;
    writeFileSync(`${OUT}/${id}.json`, E.jsonKeepingBlanks({ id, file, day: basename(dirname(file)), me: o.me, turn: o.turn, round: Math.ceil(o.turn / o.state.turnOrder.length), names, state: o.state, text: board(o.state, o.me, names), person: o.did, bot: did, personKeys: [...a], botKeys: [...b], personScore: person, botScore: bot, build: record.build })); };
  let replay; try { replay = replayRecord(record, reg, { stop: (game, applied) => {
    const s = game.state; if (open !== null && (s.turn.number > open.turn || s.result.over)) close(s);
    const next = record.inputs[applied]; if (next?.by !== "person") return false; const a = actionOf(next), me = a?.player; if (me === undefined || s.turnOrder[s.turn.activePlayerIndex] !== me) return false;
    if (open === null) { if (s.turn.step !== "precombat-main" || s.awaiting !== null || s.zones.shared.stack.length > 0) return false; open = { me, turn: s.turn.number, state: structuredClone({ ...s, eventLog: [] }), did: [], keys: [] }; }
    if (open.me === me && a.type !== undefined && !quiet(s, a)) { open.did.push(words(s, a)); const k = keyOf(s, a); if (k) open.keys.push(k); } return false; } }); } catch (e) { console.log(`${tag} threw ${String(e).slice(0, 120)}`); continue; }
  console.log(`== ${tag}: ${replay.applied}/${record.inputs.length}${replay.refused ? ` refused: ${replay.refused.why.slice(0, 80)}` : ""}; ${turns} turns, ${kept} differ, ${Math.round((Date.now() - t0) / 1000)} s`);
}
}

async function batch() {
mkdirSync(JUDGE, { recursive: true });
const d = `${CASES}/`, N = Number(rest[0] ?? 9); const cases = readdirSync(d).map((f) => { try { return JSON.parse(readFileSync(d + f, "utf8")); } catch { return null; } }).filter(Boolean);
const oracle = new Map(); for await (const line of createInterface({ input: createReadStream("engine/data/oracle/cards.jsonl") })) { if (!line.trim()) continue; const c = JSON.parse(line); const faces = c.faces ?? c.card_faces ?? []; const t = c.oracle_text || faces.map((f) => `${f.name}: ${f.oracle_text}`).join(" // "); const v = `${c.mana_cost ?? ""} ${c.type_line ?? ""}: ${t}`.replace(/\s*\n\s*/g, " / ").replace(/\([^)]*\)/g, "").slice(0, 420); oracle.set(c.name, v); for (const f of faces) if (!oracle.has(f.name)) oracle.set(f.name, v); }
let x = 987654321; const roll = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
// Dealt round the judges in order of turn, so that none has two turns of a game running: the later board shows which of
// the earlier two was played, and all three judges of 2026-12-21 noticed.
const deck = (k) => k.names[k.me]; const game = (k) => k.id.replace(/-t\d+$/, ""); cases.sort((a, b) => (deck(a) < deck(b) ? -1 : deck(a) > deck(b) ? 1 : game(a) < game(b) ? -1 : game(a) > game(b) ? 1 : a.turn - b.turn)); const key = {};
for (let b = 0; b < N; b += 1) { const part = cases.filter((_, i) => i % N === b); const seen = new Set(); const out = [];
  for (const k of part) { const flip = roll() < 0.5; key[k.id] = flip ? "B" : "A"; const [A, B] = flip ? [k.bot, k.person] : [k.person, k.bot]; const line = (l) => (l.length ? l.map((w, i) => `     ${i + 1}. ${w}`).join("\n") : "     (does nothing this turn)"); out.push(`### ${k.id} (round ${k.round}, ${k.state.turnOrder.length} players)\n${k.text}\n  TURN A:\n${line(A)}\n  TURN B:\n${line(B)}\n`);
    const s = k.state; const mine = [...s.zones.perPlayer[k.me].hand, ...s.zones.shared.battlefield.filter((i) => s.objects[i]?.controller === k.me)]; for (const i of mine) seen.add(s.objects[i].cardName); for (const o of Object.values(s.objects)) if (o?.isCommander) seen.add(o.cardName); for (const w of [...k.person, ...k.bot]) for (const m of w.matchAll(/(?:Cast|Play|Activate) ([^:â†’(]+?)(?= â†’| \(|:|$)/g)) seen.add(m[1].trim()); }
  const gloss = [...seen].filter((n) => oracle.has(n) && !/^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(n)).sort().map((n) => `- ${n} ${oracle.get(n)}`).join("\n");
  writeFileSync(`${JUDGE}/cards${b + 1}.md`, gloss); writeFileSync(`${JUDGE}/cases${b + 1}.md`, out.join("\n")); console.log(b + 1, part.length, "cases", out.join("\n").length, "chars, cards", seen.size, gloss.length, [...new Set(part.map((k) => deck(k).split(" (")[0]))].slice(0, 6).join(", ")); }
writeFileSync(`${JUDGE}/key.json`, JSON.stringify(key));
}

function report() {
const key = JSON.parse(readFileSync(`${JUDGE}/key.json`, "utf8")), rows = [];
for (let b = 1; b <= 40; b += 1) { const f = `${JUDGE}/out${b}.jsonl`; if (!existsSync(f)) continue; for (const l of readFileSync(f, "utf8").trim().split("\n")) { let r; try { r = JSON.parse(l); } catch { console.log("bad line", b, l.slice(0, 80)); continue; } if (!(r.id in key)) { console.log("unknown", b, r.id); continue; } r.batch = b; r.who = r.better === "even" || r.by === 0 ? "even" : r.better === key[r.id] ? "person" : "bot"; const k = JSON.parse(readFileSync(`${CASES}/${r.id}.json`, "utf8")); r.gap = k.personScore - k.botScore; if (Math.min(k.personScore, k.botScore) > 1e5) r.who = "even"; rows.push(r); } }

const n = (w, f = () => true) => rows.filter((r) => r.who === w && f(r)).length; console.log(rows.length, "judged: person better", n("person"), "bot better", n("bot"), "even", n("even")); for (const by of [1, 2, 3]) console.log(`  by ${by}: person ${n("person", (r) => r.by === by)} bot ${n("bot", (r) => r.by === by)}`);
const kinds = {}; for (const r of rows.filter((r) => r.who === "person")) kinds[r.kind] = (kinds[r.kind] ?? 0) + r.by; console.log(Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 16).map((x) => x.join(" ")).join("; "));
for (const r of rows.filter((r) => r.who === "person" && r.by >= 2).sort((a, b) => b.by - a.by || b.gap - a.gap)) console.log(`${r.by} ${r.id} [${r.kind}] eval ${r.gap.toFixed(0)}: ${r.why}`);
}
