// The page a `bot:judge` run of several games shows itself on (2026-12-20):
// how many games are done and roughly how long is left, which are playing,
// the totals so far, and each finished game's disagreements. Plain HTML that
// asks for `/data` every few seconds; nothing of it is kept. On this machine
// alone (127.0.0.1).
import { createServer } from "node:http";

/**
 * Serves the page. `read()` says how the run stands: `{ title, about,
 * startedAt, total, parallel, done: [{ name, seconds, text }], running:
 * [{ name, since }], totals }`. Resolves to the page's address, or `null`
 * where the port is taken.
 */
export function serveJudgePage(port, read) {
  const server = createServer((request, response) => {
    if (request.url === "/data") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(read()));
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

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>bot:judge</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { margin: 0 auto; max-width: 70rem; padding: 1rem 1.5rem 3rem; line-height: 1.4; }
  h1 { font-size: 1.3rem; margin: 0 0 0.25rem; }
  .about { opacity: 0.75; margin: 0 0 1rem; }
  .bar { height: 0.6rem; border-radius: 0.3rem; background: color-mix(in srgb, currentColor 15%, transparent); overflow: hidden; }
  .bar > div { height: 100%; background: #3b82f6; transition: width 0.5s; }
  .stat { margin: 0.4rem 0 1rem; font-variant-numeric: tabular-nums; }
  h2 { font-size: 1rem; margin: 1.5rem 0 0.5rem; }
  pre { white-space: pre-wrap; font-size: 0.8rem; margin: 0; padding: 0.6rem 0.8rem; border-radius: 0.4rem;
        background: color-mix(in srgb, currentColor 6%, transparent); }
  details { margin: 0 0 0.5rem; }
  summary { cursor: pointer; }
  ul { margin: 0; padding-left: 1.2rem; }
</style>
</head>
<body>
<h1 id="title">bot:judge</h1>
<p class="about" id="about"></p>
<div class="bar"><div id="fill" style="width:0%"></div></div>
<p class="stat" id="stat">waiting for the first game…</p>
<h2>Totals so far</h2>
<pre id="totals">none yet</pre>
<h2>Playing now</h2>
<ul id="running"></ul>
<h2>Finished games, newest first</h2>
<div id="done"></div>
<script>
const minutes = (s) => s < 90 ? Math.round(s) + " s" : Math.round(s / 60) + " min";
const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
async function tick() {
  let d;
  try { d = await (await fetch("/data")).json(); } catch { document.getElementById("stat").textContent = "the run has ended (or the page lost it)"; return; }
  document.getElementById("title").textContent = d.title;
  document.getElementById("about").textContent = d.about;
  const elapsed = (Date.now() - d.startedAt) / 1000;
  const n = d.done.length;
  document.getElementById("fill").style.width = (100 * n / d.total) + "%";
  // Time left: the games still to start or finish, at the rate they have finished.
  const left = n > 0 ? elapsed / n * (d.total - n) : null;
  document.getElementById("stat").textContent = n + " of " + d.total + " games done, " + minutes(elapsed) + " in" +
    (left === null ? "" : ", about " + minutes(left) + " left");
  document.getElementById("totals").textContent = d.totals || "none yet";
  document.getElementById("running").innerHTML = d.running.map((r) => "<li>" + esc(r.name) + " — " + minutes((Date.now() - r.since) / 1000) + "</li>").join("") || "<li>none</li>";
  document.getElementById("done").innerHTML = d.done.slice().reverse().map((g) =>
    "<details" + (/DIFFER/.test(g.text) ? " open" : "") + "><summary>" + esc(g.name) + " — " + minutes(g.seconds) + "</summary><pre>" + esc(g.text) + "</pre></details>").join("");
}
tick();
setInterval(tick, 4000);
</script>
</body>
</html>
`;
