/**
 * A shard: a share of the rooms, whole — their `Game`s, bots, settles, views
 * and frames — behind the main ↔ shard protocol (`shard-protocol.ts`,
 * `docs/plans/room-shards.md`). `shard-worker.ts` runs one in a worker
 * thread; tests run one in-thread over `loopback-channel.ts`.
 *
 * Inside, it's today's server: a `RoomManager` and a `RoomService`. What the
 * service sends is batched per tick into one `out`: each message encoded once
 * as UTF-8 (a message sent to several connections in a row — a spectator
 * frame — once for all of them) and its buffer transferred, not copied.
 */

import { cardRegistry } from "./card-registry.js";
import { provideComboTableFromDisk } from "./combo-table-file.js";
import type { CardRegistry } from "engine";
import type { ClientMessage, ServerMessage } from "protocol";
import { DEFAULT_CAPTURE_DIR, captureLogs } from "./capture.js";
import { importDeps, runImportJob } from "./import-deck.js";
import type { ImportDeps } from "./import-deck.js";
import { LoadMonitor } from "./load-monitor.js";
import { PendingRoom } from "./pending-room.js";
import { Room, recordGamesTo } from "./room.js";
import { GameStore } from "./game-store.js";
import { botDecisions, botDecisionTotals } from "./bot-decisions.js";
import { RoomManager } from "./room-manager.js";
import { RoomService } from "./room-service.js";
import type { ConnId, RoomEvent } from "./room-host.js";
import type { TableOpening } from "./tables.js";
import type { Delivery, FromShard, ShardConfig, ShardControl, ShardLoad, ToShard } from "./shard-protocol.js";

/** A `ShardConfig.setup` module's export: given the shard's rooms, it may
 * build some, and answers `control` commands. */
export type SetupModule = (shard: {
  readonly manager: RoomManager;
  readonly registry: CardRegistry;
  readonly index: number;
  readonly count: number;
}) => ShardControl;
import { roomSummaries } from "./status.js";

/** The rooms' side of a config: its own registry, and a manager over it. */
export function roomsFor(
  config: Pick<ShardConfig, "capture" | "pacing" | "games">,
  registry: CardRegistry = cardRegistry(),
): { readonly registry: CardRegistry; readonly manager: RoomManager } {
  // Spellbook's combos for any deck, read from disk the first time a bot on
  // this thread asks (`combo-table.ts`).
  provideComboTableFromDisk();
  // Each game a room on this thread plays, kept as it ends (`game-store.ts`).
  if (config.games != null) {
    const store = new GameStore({
      dir: config.games.dir,
      ...(config.games.maxBytes !== undefined ? { maxBytes: config.games.maxBytes } : {}),
    });
    recordGamesTo({ build: config.games.build, where: "server", deliver: (record) => void store.write(record) });
  }
  const manager = new RoomManager({
    ...(config.capture !== null
      ? {
          capture: captureLogs({
            dir: config.capture.dir || DEFAULT_CAPTURE_DIR,
            registry,
            ...(config.capture.keep !== undefined ? { keep: config.capture.keep } : {}),
          }),
        }
      : {}),
    ...(config.pacing !== undefined ? { pacing: config.pacing } : {}),
  });
  return { registry, manager };
}

export interface Shard {
  /** One message from main. */
  receive(message: ToShard): void;
  /** Stops its timers and disposes its rooms' games. */
  stop(): void;
  readonly manager: RoomManager;
}

/** Posts one message to main, transferring `transfer`'s buffers. */
export type PostToMain = (message: FromShard, transfer: readonly ArrayBuffer[]) => void;

export function createShard(
  config: ShardConfig,
  post: PostToMain,
  /** A registry to share (in-thread tests); a shard builds its own without. */
  sharedRegistry?: CardRegistry,
): Shard {
  const { registry, manager } = roomsFor(config, sharedRegistry);
  const encoder = new TextEncoder();

  // One tick's output, flushed in a microtask once the tick's work is done.
  let deliveries: Delivery[] = [];
  let lastMessage: ServerMessage | null = null;
  let rooms: RoomEvent[] = [];
  let tables: TableOpening[] = [];
  let transfer: ArrayBuffer[] = [];
  let flushing = false;
  let stopped = false;

  const flush = (): void => {
    flushing = false;
    if (stopped || (deliveries.length === 0 && rooms.length === 0 && tables.length === 0)) return;
    const out: FromShard = { t: "out", deliveries, rooms, ...(tables.length > 0 ? { tables } : {}) };
    const buffers = transfer;
    deliveries = [];
    lastMessage = null;
    rooms = [];
    tables = [];
    transfer = [];
    post(out, buffers);
  };
  const schedule = (): void => {
    if (flushing) return;
    flushing = true;
    queueMicrotask(flush);
  };

  const service = new RoomService(
    manager,
    {
      send: (conn: ConnId, message: ServerMessage) => {
        const last = deliveries.at(-1);
        if (last !== undefined && message === lastMessage) {
          (last.conns as ConnId[]).push(conn);
          return;
        }
        // `TextEncoder.encode` makes a buffer of its own (not one of
        // `Buffer`'s pooled slabs), so it can be transferred.
        const data = encoder.encode(JSON.stringify(message));
        deliveries.push({ conns: [conn], data });
        transfer.push(data.buffer as ArrayBuffer);
        lastMessage = message;
        schedule();
      },
      roomChanged: (event) => {
        rooms.push(event);
        schedule();
      },
      // A waiting room starting as a table: main's from here.
      tableStarted: (opening) => {
        tables.push(opening);
        schedule();
      },
    },
    {
      builder: config.builder,
      ...(config.reapIdleMs !== undefined ? { reapIdleMs: config.reapIdleMs } : {}),
      ...(config.reapIntervalMs !== undefined ? { reapIntervalMs: config.reapIntervalMs } : {}),
    },
  );

  const monitor = new LoadMonitor({ decisions: botDecisions(), totals: botDecisionTotals });
  const load = (): ShardLoad => ({ ...monitor.read(), rooms: manager.all().length });
  const loadTimer = setInterval(() => post({ t: "load", report: load() }, []), config.loadReportMs);
  loadTimer.unref();

  const deps: ImportDeps | null = config.importJobs ? importDeps(registry) : null;

  // dev-rooms' boards and ops (`config.setup`): loaded before `ready`, so
  // the rooms it builds are routed from the start.
  let controller: ShardControl | null = null;
  const setupDone: Promise<void> =
    config.setup === undefined
      ? Promise.resolve()
      : import(config.setup).then((mod: { setup: SetupModule }) => {
          controller = mod.setup({ manager, registry, index: config.index, count: config.shardCount ?? 1 });
        });

  const receive = (message: ToShard): void => {
    if (stopped) return;
    switch (message.t) {
      case "msg": {
        let parsed: ClientMessage;
        try {
          parsed = JSON.parse(message.raw) as ClientMessage;
        } catch {
          // Main parsed it before forwarding; nothing else sends here.
          return;
        }
        if (config.testHooks === true && (parsed as { type: string }).type === "__crash") {
          // Uncaught, outside any handler: what a bug past `settle`'s catch
          // or an out-of-memory does to a worker.
          setTimeout(() => {
            throw new Error("__crash (a test hook)");
          });
          return;
        }
        service.handle(message.conn, parsed, message.roomId);
        return;
      }
      case "close":
        service.close(message.conn);
        return;
      case "unspectate":
        service.unspectate(message.conn);
        return;
      case "status":
        post(
          { t: "status", req: message.req, rooms: roomSummaries(manager), roomsCreated: manager.roomsCreated, load: load() },
          [],
        );
        return;
      case "import": {
        const job = message.job;
        const out = (kind: "line" | "reject" | "end", text?: string): void =>
          post({ t: "import", job, kind, ...(text !== undefined ? { text } : {}) }, []);
        if (deps === null) {
          out("reject", "this shard doesn't run imports");
          return;
        }
        void runImportJob(message.text, deps, {
          line: (value) => out("line", JSON.stringify(value)),
          reject: (text) => out("reject", text),
          end: () => out("end"),
        });
        return;
      }
      case "control": {
        const req = message.req;
        // Its answer goes after whatever frames the command pushed: they
        // flush in a microtask queued while it ran.
        setupDone
          .then(() => {
            if (controller === null) throw new Error("this shard has no setup module");
            return controller.control(message.cmd);
          })
          .then(
            (out) =>
              post(
                {
                  t: "control",
                  req,
                  ok: true,
                  json: JSON.stringify(out.result ?? null),
                  ...(out.dropConnections === true ? { dropConnections: true } : {}),
                },
                [],
              ),
            (err: unknown) =>
              post({ t: "control", req, ok: false, json: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }) }, []),
          );
        return;
      }
      case "stop":
        stop();
        return;
    }
  };

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    clearInterval(loadTimer);
    monitor.stop();
    service.stop();
    for (const room of manager.all()) if (room instanceof Room) room.dispose();
  };

  const announce = (): void =>
    post(
      {
        t: "ready",
        rooms: manager.all().map((room) => ({
          id: room.id,
          kind: manager.kindOf(room.id) ?? "adopted",
          stage: room instanceof PendingRoom ? "waiting" : room.game.state.result.over ? "finished" : "playing",
          bots: room instanceof PendingRoom ? room.botsPossible() : room.botsPlaying(),
        })),
      },
      [],
    );
  if (config.setup === undefined) announce();
  else {
    setupDone.then(announce, (err: unknown) => {
      // A shard that can't set up never says it's ready: thrown out of the
      // event loop, it ends the worker, and the host's start fails.
      setTimeout(() => {
        throw err;
      });
    });
  }

  return { receive, stop, manager };
}
