// The page `bot:versus` shows its run on (2026-12-15, the user: "can you show
// progress on these games as they run?"): how many games are done and the time
// left, the tested seat's share of them against the even one, which games are
// playing, and every table's results. Plain HTML that asks for `/data` every
// few seconds; nothing of it is kept.
import { createServer } from "node:http";

/**
 * Serves the page on this machine alone. `read()` says how the run stands:
 * `{ title, about, startedAt, jobs, rows, running }`, the jobs in their order
 * as `{ seed, tested, names }`, the rows as `bot:versus` keeps them, and
 * `running` a Map of `keyOf` to when that game began. Resolves to the page's
 * address, or `null` where the port is taken.
 */
export function serveProgress(port, read) {
  const server = createServer((request, response) => {
    if (request.url === "/data") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(standing(read())));
      return;
    }
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(PAGE);
  });
  // The run ends when its games do, with the page open or not.
  server.unref();
  return new Promise((done) => {
    server.once("error", () => done(null));
    server.listen(port, "127.0.0.1", () => done(`http://localhost:${port}/`));
  });
}

export const keyOf = (seed, tested, names) => `${seed}|${tested}|${names.join()}`;

/** A game's share for the tested seat: an even one where nobody won it. */
const shareOf = (row) => {
  const even = 1 / row.decks.length;
  if (row.error || !row.over || row.winner === null) return even;
  return row.winner === row.tested ? 1 : 0;
};

/** The tested seat's share of the games with its 95% Wilson interval. */
export function winShare(rows) {
  const n = rows.length;
  if (n === 0) return { n, wins: 0, share: 0, low: 0, high: 1, even: 0.25 };
  const wins = rows.reduce((sum, row) => sum + shareOf(row), 0);
  const share = wins / n;
  const z = 1.96;
  const spread = 1 + (z * z) / n;
  const middle = (share + (z * z) / (2 * n)) / spread;
  const half = (z * Math.sqrt((share * (1 - share)) / n + (z * z) / (4 * n * n))) / spread;
  return { n, wins, share, low: middle - half, high: middle + half, even: rows.reduce((sum, row) => sum + 1 / row.decks.length, 0) / n };
}

/** What a seat's thinking took, in seconds a game: the tested one's, and the rest's. */
export function thinking(rows) {
  const timed = rows.filter((row) => row.seatSeconds !== undefined);
  if (timed.length === 0) return { tested: 0, others: 0 };
  const sum = (of) => timed.reduce((total, row) => total + of(row), 0) / timed.length;
  return {
    tested: sum((row) => row.seatSeconds[row.tested]),
    others: sum((row) => row.seatSeconds.filter((_, seat) => seat !== row.tested).reduce((a, b) => a + b, 0) / (row.seatSeconds.length - 1)),
  };
}

function standing({ title, about, startedAt, already, jobs, rows, running }) {
  const now = Date.now();
  const done = new Map(rows.map((row) => [keyOf(row.seed, row.tested, row.decks), row]));
  const cellOf = (job) => {
    const key = keyOf(job.seed, job.tested, job.names);
    const row = done.get(key);
    if (row !== undefined) {
      const state = row.error || !row.over ? "stopped" : row.winner === row.tested ? "won" : "lost";
      return { state, seconds: row.seconds, turns: row.turns, by: row.winner === null ? null : row.decks[row.winner] };
    }
    const began = running.get(key);
    return began === undefined ? { state: "waiting" } : { state: "playing", seconds: Math.round((now - began) / 1000) };
  };
  const seeds = [...new Set(jobs.map((job) => job.seed))];
  const tables = new Map();
  for (const job of jobs) {
    const name = job.names.join();
    const table = tables.get(name) ?? { decks: job.names, games: seeds.map(() => []) };
    table.games[seeds.indexOf(job.seed)][job.tested] = cellOf(job);
    tables.set(name, table);
  }
  const played = rows.length - already;
  const spent = now - startedAt;
  return {
    title,
    about,
    total: jobs.length,
    ...winShare(rows),
    thinking: thinking(rows),
    spent,
    left: played > 0 ? (spent / played) * (jobs.length - rows.length) : null,
    seeds,
    tables: [...tables.values()],
  };
}

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>bot:versus</title>
<style>
  :root { --page: #f6f6f6; --card: #fff; --ink: #191919; --soft: #666; --line: #e7e7e7; --won: #0aac23; --mark: #2a78d6; }
  @media (prefers-color-scheme: dark) {
    :root { --page: #111; --card: #191919; --ink: #efefef; --soft: #9c9c9c; --line: #303030; --mark: #5b9bea; }
  }
  * { box-sizing: border-box; }
  body { margin: auto; max-width: 1100px; padding: 20px; background: var(--page); color: var(--ink); font: 14px/1.45 system-ui, sans-serif; }
  h1 { font-size: 20px; margin: 0; }
  h2 { font-size: 14px; margin: 0 0 10px; }
  p { margin: 4px 0 16px; color: var(--soft); }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; margin-bottom: 14px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-bottom: 14px; }
  .tiles .card { margin: 0; }
  .small { color: var(--soft); font-size: 12px; }
  .figure { font-size: 26px; font-weight: 600; line-height: 1.25; }
  .track { height: 6px; border-radius: 3px; background: var(--line); margin-top: 8px; overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--mark); }
  .range { position: relative; height: 44px; margin: 6px 8px 0; }
  .range > * { position: absolute; }
  .range .axis { left: 0; right: 0; top: 14px; height: 1px; background: var(--line); }
  .range .likely { top: 11px; height: 6px; border-radius: 3px; background: var(--mark); opacity: .35; }
  .range .even { top: 2px; width: 2px; height: 24px; margin-left: -1px; background: var(--ink); }
  .range .now { top: 8px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: var(--mark); border: 2px solid var(--card); }
  .range span { top: 27px; transform: translateX(-50%); font-size: 11px; color: var(--soft); white-space: nowrap; }
  .wide { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; }
  td, th { text-align: left; padding: 4px 8px 4px 0; border-bottom: 1px solid var(--line); font-weight: 400; }
  th { color: var(--soft); font-size: 12px; }
  tr:last-child td { border-bottom: 0; }
  .number { text-align: right; font-variant-numeric: tabular-nums; }
  .games { display: flex; gap: 3px; }
  .game { width: 24px; height: 22px; border-radius: 4px; display: grid; place-items: center; font-size: 11px; font-weight: 600; border: 1px solid var(--line); color: var(--soft); }
  .game.won { background: var(--won); border-color: var(--won); color: #0b0b0b; }
  .game.lost { background: var(--line); }
  .game.stopped { border-style: dashed; }
  .game.waiting { opacity: .45; }
  .game.playing { border: 2px solid var(--mark); color: var(--ink); }
  .key { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 10px; color: var(--soft); font-size: 12px; }
  .key span { display: flex; gap: 6px; align-items: center; }
</style>
</head>
<body>
<h1 id="title"></h1>
<p id="about"></p>
<div class="tiles">
  <div class="card"><div class="small">Games finished</div><div class="figure" id="done"></div><div class="track"><i id="track"></i></div></div>
  <div class="card"><div class="small">Time left, about</div><div class="figure" id="left"></div><div class="small" id="spent"></div></div>
  <div class="card"><div class="small">Thinking in a game, the tested seat</div><div class="figure" id="tested"></div><div class="small" id="others"></div></div>
</div>
<div class="card"><h2>Games the tested seat won</h2><div class="figure" id="share"></div><div class="small" id="wins"></div><div class="range" id="range"></div></div>
<div class="card"><h2>Playing now</h2><div class="wide"><table id="playing"></table></div></div>
<div class="card">
  <h2>Every table</h2>
  <div class="key">
    <span><b class="game won">W</b>won by the tested deck</span><span><b class="game lost">L</b>lost</span>
    <span><b class="game playing">•</b>playing</span><span><b class="game stopped">S</b>not played out</span><span><b class="game waiting"></b>waiting</span>
  </div>
  <div class="wide"><table id="tables"></table></div>
</div>
<script>
  const at = (id) => document.getElementById(id);
  const safe = (text) => String(text).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt() + ";");
  const percent = (x) => (100 * x).toFixed(1) + "%";
  const minutes = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min"; };
  const clock = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const short = (name) => name.split(" by ")[0].replace(" (avg)", "").split(",")[0];
  const names = (table) => safe(table.decks.map(short).join(" · "));
  const LETTER = { won: "W", lost: "L", playing: "•", stopped: "S", waiting: "" };

  function cell(table, game, tested) {
    const how = game.state === "lost" ? "lost to " + (game.by ? short(game.by) : "nobody") : game.state;
    const told = short(table.decks[tested]) + " tested: " + how + (game.turns ? ", turn " + game.turns : "") + (game.seconds === undefined ? "" : ", " + clock(game.seconds));
    return '<div class="game ' + game.state + '" title="' + safe(told) + '">' + LETTER[game.state] + "</div>";
  }

  function range(d) {
    // Twice the even share fills the line.
    const x = (share) => Math.min(100, (50 * share) / d.even) + "%";
    return '<div class="axis"></div><div class="likely" style="left:' + x(d.low) + ";width:calc(" + x(d.high) + " - " + x(d.low) + ')"></div>' +
      '<div class="even" style="left:50%"></div><div class="now" style="left:' + x(d.share) + '"></div>' +
      '<span style="left:0">0%</span><span style="left:50%">even, ' + Math.round(100 * d.even) + '%</span><span style="left:100%">' + Math.round(200 * d.even) + (d.even < 0.5 ? "%+" : "%") + "</span>";
  }

  async function show() {
    let d;
    try { d = await (await fetch("/data")).json(); } catch { at("spent").textContent = "the run has ended"; return; }
    document.title = d.n + "/" + d.total + " · bot:versus";
    at("title").textContent = d.title;
    at("about").textContent = d.about;
    at("done").textContent = d.n + " of " + d.total;
    at("track").style.width = (100 * d.n) / d.total + "%";
    at("left").textContent = d.n === d.total ? "done" : d.left === null ? "…" : minutes(d.left);
    at("spent").textContent = "running for " + minutes(d.spent);
    at("tested").textContent = d.thinking.tested.toFixed(0) + " s";
    at("others").textContent = "each of the others " + d.thinking.others.toFixed(0) + " s";
    at("share").textContent = d.n === 0 ? "…" : percent(d.share);
    at("wins").textContent = d.n === 0 ? "" : +d.wins.toFixed(2) + " of " + d.n + " games; the true share is likely between " + percent(d.low) + " and " + percent(d.high);
    at("range").innerHTML = d.n === 0 ? "" : range(d);
    const playing = d.tables.flatMap((table) => table.games.flatMap((games, s) => games.map((game, tested) => ({ table, game, tested, seed: d.seeds[s] }))))
      .filter((one) => one.game.state === "playing").sort((a, b) => b.game.seconds - a.game.seconds);
    at("playing").innerHTML = "<tr><th>Table</th><th>Tested deck</th><th class=number>Seed</th><th class=number>For</th></tr>" +
      playing.map((one) => "<tr><td>" + names(one.table) + "</td><td>" + safe(short(one.table.decks[one.tested])) + "</td><td class=number>" + one.seed + "</td><td class=number>" + clock(one.game.seconds) + "</td></tr>").join("");
    at("tables").innerHTML = "<tr><th>Table</th>" + d.seeds.map((seed) => "<th>Seed " + seed + "</th>").join("") + "</tr>" +
      d.tables.map((table) => "<tr><td>" + names(table) + "</td>" + table.games.map((games) => '<td><div class="games">' + games.map((game, tested) => cell(table, game, tested)).join("") + "</div></td>").join("") + "</tr>").join("");
  }
  show();
  setInterval(show, 3000);
</script>
</body>
</html>
`;
