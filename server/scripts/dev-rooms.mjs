// A room server preloaded with known board states, for checking client
// changes in a browser without playing a game up to the position under test.
//
//   npm run build -w engine && npm run dev-rooms -w server
//   npm run dev -w client        # then open http://localhost:5173/?room=FOURP
//
// Serves every scenario in scripts/dev-scenarios.mjs as a room on
// ws://localhost:4000 (or $PORT), in place of the real server, and takes
// commands on a loopback-only HTTP port, 4099 (or $CONTROL_PORT):
//
//   curl -s localhost:4099 -d '{"op":"list"}'
//   curl -s localhost:4099 -d '{"op":"state","room":"FOURP"}'
//   curl -s localhost:4099 -d '{"op":"reset","room":"FOURP"}'
//   curl -s localhost:4099 -d '{"op":"spawn","room":"FOURP","player":"alice","cards":["Serra Angel"]}'
//   curl -s localhost:4099 -d '{"op":"move","room":"FOURP","names":["Serra Angel"],"to":"graveyard"}'
//   curl -s localhost:4099 -d '{"op":"life","room":"FOURP","player":"dave","value":5}'
//   curl -s localhost:4099 -d '{"op":"objects","room":"TREES","names":["Warrior Token"]}'
//   curl -s localhost:4099 -d '{"op":"eval","room":"FOURP","js":"return game.state.turn"}'
//
// Every command that changes a room pushes the result to its browsers at
// once. Changes go straight into the game the way `Game.debugSpawn` does, so
// anything they trigger (a creature leaving under Vela, say) waits for the
// next priority window like any other trigger. `reset` is the clean way
// back: it rebuilds the room from its scenario and drops every connection,
// and each tab reconnects and reclaims its seat by itself.
//
// Rooms pace their bots the way the real server does (realtime, one move per
// frame shown), so animations and the ack gate behave as they do in play.
//
// `--shards N` (or $DEV_ROOMS_SHARDS) runs the rooms on N worker threads as
// the real server's `--shards` does (`docs/plans/room-shards.md`): the boards
// and the ops are `dev-rooms-shard.mjs`, run in each shard (the scenarios
// dealt out among them); this thread keeps the sockets and the command port,
// fans `list` out to every shard and sends every other op to the shard that
// holds its room — `eval` runs there. 0, the default, runs everything here.

import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { COMPRESSION, attachTransport } from "../dist/transport.js";
import { handleImportRoute } from "../dist/import-route.js";
import { ReportStore, handleReportRoute } from "../dist/problem-reports.js";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.PORT ?? 4000);
const CONTROL_PORT = Number(process.env.CONTROL_PORT ?? 4099);
// `--kept games/<day>/<file>@<inputs>` (or $DEV_KEPT_GAME): a kept game at
// one of its moments, served as room KEPTG (`dev-rooms-shard.mjs`).
const keptAt = process.argv.indexOf("--kept");
if (keptAt >= 0 && process.argv[keptAt + 1] !== undefined) process.env.DEV_KEPT_GAME = process.argv[keptAt + 1];
const shardsAt = process.argv.indexOf("--shards");
const SHARDS = Number((shardsAt >= 0 ? process.argv[shardsAt + 1] : undefined) ?? process.env.DEV_ROOMS_SHARDS ?? 0);
if (!Number.isInteger(SHARDS) || SHARDS < 0) throw new Error(`--shards needs a whole number, 0 or more (got ${SHARDS})`);
const SETUP = new URL("./dev-rooms-shard.mjs", import.meta.url);

/** The rooms' host, once it's made: it reads a pasted list where it keeps
 * the card pool, as the real server's does (`src/index.ts`). */
let roomHost;
const httpServer = createServer((req, res) => {
  // `POST /import-deck`: a blitz and the deck builder's import. Without it
  // the request was never answered, and a pasted list sat at "Reading your
  // list…" for good (found 2026-11-15).
  if (
    roomHost !== undefined &&
    handleImportRoute(req, res, (text, sink) => roomHost.importDeck(text, sink), process.env.CLIENT_ORIGIN ?? "*")
  ) {
    return;
  }
  // `POST /report`: the Game menu's "Report a problem…", kept in the OS temp
  // folder (`REPORTS_DIR` moves it) so a test's reports never reach `reports/`.
  if (handleReportRoute(req, res, devReports, () => "dev", process.env.CLIENT_ORIGIN ?? "*")) return;
  res.writeHead(404);
  res.end();
});
// No hourly cap here: the e2e suite reports from one address, run after run.
const devReports = new ReportStore({
  dir: process.env.REPORTS_DIR ?? join(tmpdir(), "deckblitz-dev-reports"),
  perHour: Infinity,
});
const wss = new WebSocketServer({ server: httpServer, perMessageDeflate: COMPRESSION });

/**
 * One command, wherever its room is: `{ ok, result | error, dropConnections }`.
 * `list` asks every shard and merges the answers.
 */
let command;

if (SHARDS === 0) {
  // Everything on this thread, as dev-rooms always ran.
  const { RoomManager } = await import("../dist/room-manager.js");
  const { DEFAULT_CAPTURE_DIR, captureLogs } = await import("../dist/capture.js");
  const { cardRegistry } = await import("../dist/card-registry.js");
  const { InProcessRoomHost } = await import("../dist/in-process-host.js");
  const { setup } = await import(SETUP.href);
  const registry = cardRegistry();
  // A developer's server: bot decisions are always kept for saving as
  // training scenarios (`src/capture.ts`), in any room created here too.
  const manager = new RoomManager({ capture: captureLogs({ dir: DEFAULT_CAPTURE_DIR, registry }) });
  const rooms = setup({ manager, registry, index: 0, count: 1 });
  // A developer's server: the scenario builder is on too.
  roomHost = new InProcessRoomHost(manager, { builder: true });
  attachTransport(wss, roomHost);
  command = async (cmd) => {
    try {
      const out = rooms.control(cmd);
      return { ok: true, result: out.result, dropConnections: out.dropConnections === true };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  };
} else {
  const { WorkerRoomHost, workerChannel } = await import("../dist/worker-host.js");
  const started = Date.now();
  const host = new WorkerRoomHost({
    shards: SHARDS,
    // `capture.dir` empty: `capture.ts`'s `DEFAULT_CAPTURE_DIR`.
    config: { builder: true, capture: { dir: "" }, loadReportMs: 1_000, setup: SETUP.href },
    spawn: (config) => workerChannel(config),
  });
  await host.start();
  console.log(`${SHARDS} room shard(s) ready in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  attachTransport(wss, host);
  roomHost = host;
  const unpack = (reply) =>
    reply.ok
      ? { ok: true, result: JSON.parse(reply.json), dropConnections: reply.dropConnections === true }
      : { ok: false, error: JSON.parse(reply.json).error };
  command = async (cmd) => {
    if (cmd.op === "list") {
      const up = host.phases().flatMap((phase, index) => (phase === "up" ? [index] : []));
      const replies = await Promise.all(up.map((index) => host.control(index, cmd)));
      const failed = replies.find((r) => !r.ok);
      if (failed !== undefined) return unpack(failed);
      return { ok: true, result: Object.assign({}, ...replies.map((r) => JSON.parse(r.json))) };
    }
    const shard = host.shardOf(cmd.room);
    if (shard === undefined) return { ok: false, error: `no room "${cmd.room}"` };
    return unpack(await host.control(shard, cmd));
  };
}

// ---- the control port --------------------------------------------------

// Nothing a browser sends is answered here. A page anywhere can POST to a
// loopback port without asking (a "simple" request has no preflight), and
// `eval` runs what it is sent (the 2026-11-18 review). The dev page reaches
// this port through Vite's proxy, which checks the page is its own and drops
// these headers (`client/vite.config.ts`); scripts, curl and the tests send
// neither.
const fromBrowser = (req) => req.headers.origin !== undefined || req.headers["sec-fetch-site"] !== undefined;

createServer((req, res) => {
  if (fromBrowser(req)) {
    req.resume();
    res.statusCode = 403;
    res.setHeader("Content-Type", "application/json");
    res.end(`${JSON.stringify({ error: "the command port takes no requests from a browser" })}\n`);
    return;
  }
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", async () => {
    res.setHeader("Content-Type", "application/json");
    let cmd;
    try {
      cmd = body ? JSON.parse(body) : { op: "list" };
    } catch (err) {
      res.statusCode = 400;
      res.end(`${JSON.stringify({ error: String(err?.message ?? err) })}\n`);
      return;
    }
    // The host's own account of itself (`RoomHost.status`): every room, and
    // the tables, whose games no room here holds. For the tests that check
    // where a game is being played.
    if (cmd.op === "status") {
      res.end(`${JSON.stringify(await roomHost.status(), null, 2)}\n`);
      return;
    }
    // Every socket closed from this end, as a network that went away would:
    // for the tests of pages finding their way back.
    if (cmd.op === "drop") {
      for (const client of wss.clients) client.close();
      res.end("null\n");
      return;
    }
    const out = await command(cmd);
    if (!out.ok) {
      res.statusCode = 400;
      res.end(`${JSON.stringify({ error: out.error })}\n`);
      return;
    }
    if (out.dropConnections) for (const client of wss.clients) client.close();
    res.end(`${JSON.stringify(out.result ?? null, null, 2)}\n`);
  });
}).listen(CONTROL_PORT, "127.0.0.1");

httpServer.listen(PORT, async () => {
  console.log(`dev rooms on ws://localhost:${PORT}, commands on http://127.0.0.1:${CONTROL_PORT}`);
  const listed = await command({ op: "list" });
  for (const [code, info] of Object.entries(listed.result ?? {})) {
    console.log(`  ${code}  ${info.url}\n         ${info.about}`);
  }
});
