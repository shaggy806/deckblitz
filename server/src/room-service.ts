/**
 * The rooms' side of the wire: takes each connection's `ClientMessage`s,
 * dispatches them to the matching `Room`/`PendingRoom`/`RoomManager` call, and
 * pushes `ServerMessage`s back through an outbox. Knows nothing of sockets — a
 * connection is a `ConnId` — so the same service runs on the main thread
 * (`InProcessRoomHost`) or, per the shard design (`docs/plans/room-shards.md`),
 * inside a worker that owns a share of the rooms.
 *
 * Everything it keeps per connection — the room it's bound to, what it
 * spectates, what of each room's event log and art it has been sent — is an
 * instance field, so two services never share any of it.
 */

import { COMMANDER_RULES, SPECTATOR } from "engine/local";
import type { ArtManifestEntry, PlayerId, PlayerView } from "engine/local";
import type { ClientMessage, SavedTable, SeatStatus, ServerMessage } from "protocol";
import { SEATS } from "./decks.js";
import { freshIdSalt } from "./room-manager.js";
import type { RoomManager } from "./room-manager.js";
import type { Room, Connection } from "./room.js";
import type { CaptureLog } from "./capture.js";
import { PendingRoom } from "./pending-room.js";
import type { BuilderSession } from "./builder.js";
import type { TutorialSession } from "./tutorial-session.js";
import type { ConnId, RoomEvent, RoomStage } from "./room-host.js";
import { MAX_STATE_CHARS } from "./room-code.js";
import type { TableOpening } from "./tables.js";

/** Where a service's messages go. */
export interface ServiceOutbox {
  /** One message for one connection. */
  send(conn: ConnId, message: ServerMessage): void;
  /** A room appeared, moved to another stage, or went. */
  roomChanged?(event: RoomEvent): void;
  /**
   * A waiting room starts as a **table**: its game is played on its players'
   * own devices, and the host that gave this keeps its order and its log
   * (`tables.ts`; `docs/plans/replicated-rooms.md`). Given only by a host
   * that keeps tables: without it every game starts as a `Room` here. The
   * waiting room is removed right after, reported `gone` as any is.
   */
  tableStarted?(opening: TableOpening): void;
}

/** What a server offers beyond the public game, and how it looks after its
 * rooms. */
export interface RoomServerOptions {
  /** The scenario builder's messages (`builder.ts`): a developer's server
   * only, since it lets a client put any card anywhere. */
  readonly builder?: boolean;
  /** Reap rooms with nobody connected once idle this long
   * (`RoomManager.reapIdle`), checking every `reapIntervalMs`. Off without
   * both. */
  readonly reapIdleMs?: number;
  readonly reapIntervalMs?: number;
  /** How long a start waits for a page that said it will shortly be able to
   * hold a copy (`table-capable`'s `soon`). 12 s unless given. */
  readonly startHoldMs?: number;
}

/** See `RoomServerOptions.startHoldMs`: the test laptop's worker takes 3 to
 * 10 s to load the card pool, more with its two cores busy. */
const START_HOLD_MS = 12_000;
/** How long a page's "shortly" is believed. */
const SOON_MS = 20_000;
/** What a connection is told when its seat is taken with its own token, from
 * another tab or device (`satDown`). A table says the same (`tables.ts`,
 * which this file can't import values from). */
const SEAT_MOVED =
  "This seat is now being played in another tab or on another device. Reload this page to play it here.";

/** What one broadcast's spectators have in common: the view, the seats, and
 * each distinct frame made so far, by the log slice and art it carries. */
interface SharedSpectatorFrame {
  readonly view: PlayerView;
  readonly seats: readonly SeatStatus[];
  readonly frames: Map<string, ServerMessage>;
}

/** A room's stage, as `RoomEvent`s report it. */
function stageOf(room: Room | PendingRoom): RoomStage {
  if (room instanceof PendingRoom) return "waiting";
  return room.game.state.result.over ? "finished" : "playing";
}

/** A room's bots, as `RoomEvent`s report them: the ones playing, or the most
 * a waiting table could still seat. */
function botsOf(room: Room | PendingRoom): number {
  return room instanceof PendingRoom ? room.botsPossible() : room.botsPlaying();
}

/** Throws unless `connection` holds `room`'s host role — see `HostRole`. */
function requireHost(room: Room | PendingRoom, connection: Connection, what: string): void {
  if (!room.isHost(connection)) throw new Error(`only the host can ${what}`);
}

/** A `room-joined` for one connection — `isHost` differs per recipient —
 * with how many watch a waiting room (`spectators`). */
/**
 * A seat is held by its token: a string its tab made up. One that is no
 * string, or empty, came from a page gone wrong. Taken as it came (before
 * 2026-12-10), a number or an object made a seat nobody could come back to,
 * and `null` one a connection sat in that still read open, for the next
 * `take-seat` to take from under it.
 */
function requireSeatToken(clientToken: unknown): asserts clientToken is string {
  if (typeof clientToken !== "string" || clientToken === "") throw new Error("a seat is claimed with a token");
}

function roomJoined(
  room: Room | PendingRoom,
  connection: Connection,
  spectators: number,
): Extract<ServerMessage, { type: "room-joined" }> {
  return {
    type: "room-joined",
    roomId: room.id,
    seats: room.seatStatuses(),
    isHost: room.isHost(connection),
    botSpeed: room.botSpeed,
    ...(room instanceof PendingRoom ? { settings: room.settings } : {}),
    ...(room instanceof PendingRoom && spectators > 0 ? { spectators } : {}),
    seat: room.seatOf(connection),
    ...(room instanceof PendingRoom && room.saved !== null
      ? { saved: { turn: room.saved.turn, round: room.saved.round } }
      : {}),
    pending: room instanceof PendingRoom,
  };
}

/** A save a device asks a waiting room for, as far as the server reads it:
 * its seats. The game itself is the devices' to read. */
function checkedSave(saved: SavedTable): SavedTable {
  const seats = saved?.recipe?.seats;
  const known = new Set(SEATS.map((s) => s.id));
  if (
    typeof saved?.state !== "string" ||
    saved.state.length > MAX_STATE_CHARS ||
    !Array.isArray(seats) ||
    seats.length < 2 ||
    seats.length > SEATS.length ||
    new Set(seats.map((s) => s?.player)).size !== seats.length ||
    !seats.every(
      (s) =>
        known.has(s?.player) &&
        typeof s.bot === "boolean" &&
        (s.name === null || (typeof s.name === "string" && s.name.length <= 100)) &&
        (s.deck === undefined || (typeof s.deck === "string" && s.deck.length <= 300)),
    ) ||
    !seats.some((s) => s.player === saved.seat && !s.bot) ||
    !Array.isArray(saved.recipe.config?.decks) ||
    !["fast", "normal", "slow"].includes(saved.recipe.botSpeed) ||
    typeof saved.turn !== "number" ||
    (saved.round !== null && typeof saved.round !== "number")
  ) {
    throw new Error("this saved game is damaged and can't be opened");
  }
  return saved;
}

export class RoomService {
  readonly manager: RoomManager;
  private readonly outbox: ServiceOutbox;
  private readonly builderEnabled: boolean;

  /** One stable `Connection` per `ConnId`: rooms tell connections apart by
   * identity. */
  private readonly connections = new Map<ConnId, Connection>();

  /** The code of the room each connection last joined, claimed a seat in or
   * started — what its closing disconnects from. The code, not the room: a
   * room replaced under it, or gone, isn't kept alive by it. */
  private readonly boundRoom = new Map<ConnId, string>();

  /**
   * The connections that said they keep the event log themselves
   * (`event-deltas`), so a frame can carry only the events they haven't had.
   * Any other connection — a client from before the message existed, a script
   * — gets the whole log in every frame, as it always did.
   */
  private readonly eventDeltas = new WeakSet<Connection>();
  /** The connections whose pages can hold a copy of a game, and the build
   * each runs (`table-capable`). */
  private readonly copyBuilds = new WeakMap<Connection, string>();
  /** The connections whose pages said they will shortly be able to
   * (`table-capable`'s `soon`), and when each said so. */
  private readonly copySoon = new WeakMap<Connection, number>();
  /** Waiting rooms whose start is held for such a page: who pressed start,
   * and the timer that ends the wait. */
  private readonly heldStarts = new Map<string, { readonly by: ConnId; readonly timer: ReturnType<typeof setTimeout> }>();
  private readonly startHoldMs: number;
  /** Each connection's id, for handing a table's members to the host. */
  private readonly connIds = new WeakMap<Connection, ConnId>();

  /**
   * How much of each room's event log each connection has been sent, by room
   * code: the `Room` it was sent from and the log's length then. A rematch, a
   * builder's rebuild and a tutorial's retry or next board all put a new `Room`
   * under the same code, whose log has nothing to do with the old one's, so a
   * record from another `Room` counts for nothing. A new connection (a reload,
   * a reconnect) has no record at all.
   */
  private readonly sentEvents = new WeakMap<
    Connection,
    Map<string, { readonly room: Room; readonly count: number; readonly replaced: number }>
  >();

  /**
   * The connections watching each room without a seat (`spectate-room`), by
   * room code: a waiting room's promotion and a rematch both put a new room
   * under the same code, so spectators carry across them. They get every
   * frame, never ack (so never hold up a bot), and go when they leave or drop.
   */
  private readonly spectators = new Map<string, Set<Connection>>();

  /** The connections that have had this game's art manifest — each gets it
   * with its first frame, a reconnecting one (a new connection) again. Not
   * again for a rematch: it deals the same decks, so the art is already in. */
  private readonly sentArtManifest = new WeakSet<Connection>();
  private readonly artManifests = new WeakMap<Room, readonly ArtManifestEntry[]>();
  /** Each game's seats as its pages with no place in it were last shown
   * them (`tellBystanders`). */
  private readonly seatsShown = new WeakMap<Room, string>();

  /** The stage and bots each room was last reported with, by code. */
  private readonly stages = new Map<string, { readonly stage: RoomStage; readonly bots: number }>();
  private readonly reaper: ReturnType<typeof setInterval> | null;

  constructor(manager: RoomManager, outbox: ServiceOutbox, options: RoomServerOptions = {}) {
    this.manager = manager;
    this.outbox = outbox;
    this.builderEnabled = options.builder === true;
    this.startHoldMs = options.startHoldMs ?? START_HOLD_MS;
    // Every frame a promoted room publishes — whether it came from a message
    // just handled or from a bot the room released on its own clock — goes out
    // through here.
    manager.onRoomUpdate = this.broadcast;
    manager.onRoomAdded = (id) => {
      const room = manager.get(id);
      if (room !== undefined) this.noteStage(room);
    };
    manager.onRoomRemoved = (id, kind) => {
      this.stages.delete(id);
      // What each connection had of its log holds the room itself.
      for (const connection of this.connections.values()) this.forgetSentEvents(connection, id);
      this.outbox.roomChanged?.({ id, kind, stage: "gone", bots: 0 });
    };
    const { reapIdleMs, reapIntervalMs } = options;
    if (reapIdleMs !== undefined && reapIntervalMs !== undefined) {
      this.reaper = setInterval(() => {
        const reaped = manager.reapIdle(reapIdleMs);
        if (reaped > 0) console.log(`reaped ${reaped} idle room(s)`);
      }, reapIntervalMs);
      this.reaper.unref();
    } else {
      this.reaper = null;
    }
  }

  /** Stops the reaper. The rooms stay as they are. */
  stop(): void {
    if (this.reaper !== null) clearInterval(this.reaper);
    for (const held of this.heldStarts.values()) clearTimeout(held.timer);
    this.heldStarts.clear();
  }

  /** Reports `room`'s stage and bots if either isn't what was last reported
   * (a seat taken or left at a waiting table, a seat handed to a bot or
   * taken back, a bot's seat out of the game). */
  private noteStage(room: Room | PendingRoom): void {
    const stage = stageOf(room);
    const bots = botsOf(room);
    const last = this.stages.get(room.id);
    if (last !== undefined && last.stage === stage && last.bots === bots) return;
    this.stages.set(room.id, { stage, bots });
    this.outbox.roomChanged?.({ id: room.id, kind: this.manager.kindOf(room.id) ?? "adopted", stage, bots });
  }

  /** The `Connection` standing for `conn` in every room it's in. */
  connection(conn: ConnId): Connection {
    let connection = this.connections.get(conn);
    if (connection === undefined) {
      connection = { send: (message) => this.outbox.send(conn, message) };
      this.connections.set(conn, connection);
      this.connIds.set(connection, conn);
    }
    return connection;
  }

  /** One message from `conn`. Whatever it throws goes back to `conn` as an
   * `error`. `roomId`, on a create, is the code to open the room under — one
   * main allocated and is already routing here; if no room ends up under it
   * (an unknown lesson), it's reported `gone` so main lets it go. */
  handle(conn: ConnId, message: ClientMessage, roomId?: string): void {
    const connection = this.connection(conn);
    try {
      this.dispatch(conn, connection, message, roomId);
    } catch (err) {
      connection.send({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
    if (roomId !== undefined && this.manager.get(roomId) === undefined) {
      const kind = message.type === "tutorial-create" ? "tutorial" : message.type === "builder-create" ? "builder" : "lobby";
      this.outbox.roomChanged?.({ id: roomId, kind, stage: "gone", bots: 0 });
    }
  }

  /** `conn` is watching a room on another shard now: it stops watching here. */
  unspectate(conn: ConnId): void {
    const connection = this.connections.get(conn);
    if (connection !== undefined) this.stopSpectating(connection);
  }

  /** `conn` closed: it stops watching, and leaves the room it's bound to. */
  close(conn: ConnId): void {
    const connection = this.connections.get(conn);
    if (connection === undefined) return;
    this.connections.delete(conn);
    this.stopSpectating(connection);
    const bound = this.boundRoom.get(conn);
    this.boundRoom.delete(conn);
    if (bound !== undefined) this.walkOut(connection, bound);
  }

  /**
   * Binds `conn` to `room`. A connection is in one room: it goes from any
   * other as a closed tab would, since only the room it is bound to hears of
   * its close. Left in the old one too (before 2026-12-10), its seat there
   * stayed "online" after the socket closed, and a room with a connected seat
   * is never reaped: a blitz played here and left for "Blitz again" stayed for
   * good, three bots and all, weighed against every later create.
   */
  private bind(conn: ConnId, connection: Connection, room: Room | PendingRoom): void {
    const was = this.boundRoom.get(conn);
    this.boundRoom.set(conn, room.id);
    if (was !== undefined && was !== room.id) this.walkOut(connection, was);
    // Nor does it go on watching another room from this one (it watches one
    // at a time, so whatever it watches elsewhere is all it watches).
    for (const [id, watching] of this.spectators) {
      if (id === room.id || !watching.has(connection)) continue;
      this.stopSpectating(connection);
      break;
    }
  }

  /** `connection` is gone from the room under `roomId` (closed, or bound to
   * another): a seat it held there is its token's to come back to, or open
   * again where it hadn't readied in a waiting room. */
  private walkOut(connection: Connection, roomId: string): void {
    // By its code: a rematch or a scenario builder's rebuild has replaced the
    // room this connection first bound to, and the one there now is the one
    // it's in. One no longer there (a lobby that started as a table) has
    // nothing to tell.
    const room = this.manager.get(roomId);
    if (room === undefined) return;
    room.disconnect(connection);
    // The host leaving hands the role to someone still here. A finished
    // game publishes no more frames of its own, so it says so with one:
    // otherwise whoever holds the role now would never be offered the
    // rematch.
    if (room instanceof PendingRoom) this.broadcastPending(room);
    else {
      if (room.game.state.result.over) room.publish();
      // No frame says a seat's player has gone: a page on the game's seat
      // screen is shown the seat nobody is in now, and so is a watcher
      // (2026-12-11), whose strip then offers the way to take it.
      this.tellBystanders(room, room.seatStatuses(), true);
    }
  }

  /**
   * Turns one published frame into one `state` message per connected seat.
   * Never called directly by a message handler: a room publishes its own
   * frames (it paces bot moves against the clients' animations, so pushes
   * don't line up one-to-one with incoming messages any more), and this is
   * wired up as `RoomManager.onRoomUpdate`. Anything that wants a push asks
   * the room for one via `room.publish()`.
   */
  private readonly broadcast = (room: Room): void => {
    this.noteStage(room);
    const seats = room.seatStatuses();
    for (const { seat, connection } of room.connectedSeats()) connection.send(this.seatFrame(room, seat, connection, seats));
    this.tellBystanders(room, seats);
    const spectators = this.spectatorsOf(room.id);
    if (spectators.length === 0) return;
    // Every spectator sees the same view; those who had the same frames
    // before get the very same message, which a shard encodes once.
    const shared: SharedSpectatorFrame = { view: room.game.viewFor(SPECTATOR), seats, frames: new Map() };
    for (const connection of spectators) connection.send(this.spectatorFrame(room, connection, shared));
  };

  /**
   * Shows a game's seats again to the pages looking at them with no place in
   * it ({@link bystanders}: the seat screen of a game under way), when they
   * have changed since those pages were last told: someone left or is back,
   * a seat changed hands. Theirs stayed as it was when they arrived (before
   * 2026-12-10), so a player waiting to take their own seat over on a new
   * device (`Room.takeOverSeat`) never saw it come free. Asked on every
   * frame, and where a seat changes with no frame (a connection gone).
   * There, `watchers` sends the spectators the frame again too, with the
   * seats as they are now: a frame they have shown is only redrawn.
   */
  private tellBystanders(room: Room, seats: readonly SeatStatus[] = room.seatStatuses(), watchers = false): void {
    const now = JSON.stringify(seats);
    if (this.seatsShown.get(room) === now) return;
    this.seatsShown.set(room, now);
    for (const bystander of this.bystanders(room)) bystander.send(this.joined(room, bystander));
    if (!watchers) return;
    const spectators = this.spectatorsOf(room.id);
    if (spectators.length === 0) return;
    const shared: SharedSpectatorFrame = { view: room.game.viewFor(SPECTATOR), seats, frames: new Map() };
    for (const connection of spectators) connection.send(this.spectatorFrame(room, connection, shared));
  }

  /** One frame of `room`'s game for the connection seated at `seat`. */
  private seatFrame(
    room: Room,
    seat: PlayerId,
    connection: Connection,
    seats: readonly SeatStatus[] = room.seatStatuses(),
  ): ServerMessage {
    const firstFrame = !this.sentArtManifest.has(connection);
    if (firstFrame) this.sentArtManifest.add(connection);
    return {
      type: "state",
      roomId: room.id,
      seq: room.frameSeq,
      game: room.gameNumber,
      seat,
      ...this.newEvents(room, room.game.viewFor(seat), connection),
      actions: room.frozen ? [] : room.actionsFor(seat),
      seats,
      autoPassing: room.isAutoPassing(seat),
      autoPassPaused: room.isAutoPassPaused(seat),
      isHost: room.isHost(connection),
      botSpeed: room.botSpeed,
      botsPaused: room.botsPaused,
      ...(room.firstPlayerChosen ? { firstPlayerChosen: true as const } : {}),
      ...(room.recipe !== null ? { canRematch: true as const } : {}),
      ...(room.stopped !== null ? { stopped: room.stopped } : {}),
      ...(room.captures !== null ? { capture: true as const } : {}),
      ...(room.builder !== null ? { builder: room.builder } : {}),
      ...(room.tutorial !== null ? { tutorial: room.tutorial } : {}),
      ...(firstFrame ? { artManifest: this.artManifestFor(room) } : {}),
    };
  }

  /** Forgets what `connection` was sent of `roomId`'s log, so its next frame
   * carries the whole of it — on joining, claiming a seat, spectating, or its
   * own `resync`. */
  private forgetSentEvents(connection: Connection, roomId: string): void {
    this.sentEvents.get(connection)?.delete(roomId);
  }

  /**
   * `view` as `connection` should get it: with only the events after the ones
   * it was last sent of this room's log, and `eventsFrom` saying where in the
   * log they start — or the whole log (`eventsFrom: 0`) on its first frame of
   * this `Room`, to a connection that doesn't keep the log, or if the log is
   * somehow shorter than what was sent. The engine's log only ever grows within
   * one `Game`, and every seat's view carries the same one (`viewFor`), so the
   * events a connection has had are the log's first `count`, whichever seat or
   * spectator it was watching from. Never touches `view` itself.
   */
  private newEvents(
    room: Room,
    view: PlayerView,
    connection: Connection,
  ): { view: PlayerView; eventsFrom: number; replaced?: true } {
    const total = view.events.length;
    let sent = this.sentEvents.get(connection);
    if (sent === undefined) this.sentEvents.set(connection, (sent = new Map()));
    const last = sent.get(room.id);
    // A game put in place of the room's (`Room.replaceGame`) has a log of its
    // own, even where it is as long: the whole of it goes.
    const from =
      this.eventDeltas.has(connection) &&
      last !== undefined &&
      last.room === room &&
      last.replaced === room.replacements &&
      last.count <= total
        ? last.count
        : 0;
    // This connection was shown the game that one took the place of: the
    // frame says so (`state.replaced`), for a client not to animate its way
    // from the old board to this one.
    const replaced = last !== undefined && last.room === room && last.replaced !== room.replacements;
    sent.set(room.id, { room, count: total, replaced: room.replacements });
    if (from !== 0) return { view: { ...view, events: view.events.slice(from) }, eventsFrom: from };
    return replaced ? { view, eventsFrom: 0, replaced: true } : { view, eventsFrom: 0 };
  }

  /** `roomJoined` for `connection`, counting the room's spectators. */
  private joined(room: Room | PendingRoom, connection: Connection): Extract<ServerMessage, { type: "room-joined" }> {
    return roomJoined(room, connection, this.spectatorsOf(room.id).length);
  }

  private spectatorsOf(roomId: string): readonly Connection[] {
    return [...(this.spectators.get(roomId) ?? [])];
  }

  /** Stops `connection` watching anything — it left, dropped, or sat down.
   * Returns whether it was watching `roomId`. `quiet`: the caller tells
   * `roomId`'s own seats itself. */
  private stopSpectating(connection: Connection, roomId?: string, quiet = false): boolean {
    let was = false;
    const left: string[] = [];
    for (const [id, set] of this.spectators) {
      if (!set.delete(connection)) continue;
      if (!(quiet && id === roomId)) left.push(id);
      if (id === roomId) was = true;
      if (set.size === 0) this.spectators.delete(id);
    }
    // A waiting room's seats are told how many still watch (`spectators`).
    for (const id of left) {
      const room = this.manager.get(id);
      if (room instanceof PendingRoom) this.broadcastPending(room);
    }
    return was;
  }

  /**
   * The connections in `room` with no place in it: bound to it (they came by
   * its code) but not seated, not watching and not its host. A page looking
   * at a full table, or one between its `join-room` and its `take-seat`.
   * They are shown the seat board like anyone (before 2026-12-10 theirs
   * stayed as it was when they arrived, whatever happened at the table) and
   * are told when the game starts.
   */
  private bystanders(room: Room | PendingRoom): Connection[] {
    const placed = new Set<Connection>(room.connectedSeats().map((s) => s.connection));
    for (const watching of this.spectators.get(room.id) ?? []) placed.add(watching);
    if (room instanceof PendingRoom) {
      const host = room.unseatedHost();
      if (host !== null) placed.add(host);
    }
    const out: Connection[] = [];
    for (const [conn, bound] of this.boundRoom) {
      if (bound !== room.id) continue;
      const connection = this.connections.get(conn);
      if (connection !== undefined && !placed.has(connection)) out.push(connection);
    }
    return out;
  }

  /** One frame of `room`'s game for a spectator: every hand hidden
   * (`SPECTATOR`'s view), no actions, the first seat nearest. Within one
   * broadcast (`shared`), spectators whose frame would read the same — the
   * same slice of the log, and the art manifest or not — get one message. */
  private spectatorFrame(room: Room, connection: Connection, shared?: SharedSpectatorFrame): ServerMessage {
    const firstFrame = !this.sentArtManifest.has(connection);
    if (firstFrame) this.sentArtManifest.add(connection);
    const sliced = this.newEvents(room, shared?.view ?? room.game.viewFor(SPECTATOR), connection);
    const key = `${sliced.eventsFrom}:${firstFrame}:${sliced.replaced === true}`;
    const same = shared?.frames.get(key);
    if (same !== undefined) return same;
    const message: ServerMessage = {
      type: "state",
      roomId: room.id,
      seq: room.frameSeq,
      game: room.gameNumber,
      seat: room.game.state.turnOrder[0],
      ...sliced,
      actions: [],
      seats: shared?.seats ?? room.seatStatuses(),
      autoPassing: false,
      autoPassPaused: false,
      isHost: false,
      botSpeed: room.botSpeed,
      botsPaused: room.botsPaused,
      ...(room.firstPlayerChosen ? { firstPlayerChosen: true as const } : {}),
      ...(room.stopped !== null ? { stopped: room.stopped } : {}),
      spectating: true,
      ...(firstFrame ? { artManifest: this.artManifestFor(room) } : {}),
    };
    shared?.frames.set(key, message);
    return message;
  }

  /** Every card in the room's decks, worked out once: the cards are all there
   * from the start, and none join a deck later. */
  private artManifestFor(room: Room): readonly ArtManifestEntry[] {
    let manifest = this.artManifests.get(room);
    if (manifest === undefined) {
      manifest = room.game.artManifest();
      this.artManifests.set(room, manifest);
    }
    return manifest;
  }

  /** The capture log of a room that keeps one, for its host — see
   * `capture.ts`. */
  private requireCaptures(roomId: string, connection: Connection): CaptureLog {
    const room = this.requireActiveRoom(roomId);
    requireHost(room, connection, "capture positions");
    if (room.captures === null) throw new Error("this server isn't capturing (start it with --capture)");
    return room.captures;
  }

  /** Every currently-connected seat of a still-waiting room gets a refreshed
   * seat list (no `state` — there's no `Game` yet), same as `broadcast` does
   * for a real `Room`. */
  private broadcastPending(room: PendingRoom, except?: Connection): void {
    this.noteStage(room);
    const connections = room.connectedSeats().map((s) => s.connection);
    // A host who hasn't picked a seat yet is running the table from the seat
    // picker, and needs to see it change as much as anyone seated.
    const host = room.unseatedHost();
    if (host !== null) connections.push(host);
    // And so does a page with no place here yet: one looking at a full table
    // sees a seat open, and one still on its way to a seat sees the table as
    // it is.
    connections.push(...this.bystanders(room));
    for (const connection of connections) {
      if (connection !== except) connection.send(this.joined(room, connection));
    }
    for (const connection of this.spectatorsOf(room.id)) {
      if (connection !== except) connection.send({ ...this.joined(room, connection), spectating: true });
    }
  }

  /** The connections seated at `room` as it stands. */
  private seatedAt(room: Room | PendingRoom): ReadonlySet<Connection> {
    return new Set(room.connectedSeats().map((s) => s.connection));
  }

  /**
   * `connection` has just sat down in `room` (a claim, a take): it is bound
   * there and no longer watching, whoever it took the seat from is told, and
   * the room shows everyone.
   *
   * Sitting down ends watching: still counted a spectator (before
   * 2026-12-10), a watcher who took a seat was sent the seat board twice,
   * once as someone who can't sit, and the table went on counting them among
   * those watching.
   */
  private satDown(conn: ConnId, connection: Connection, room: Room | PendingRoom, before: ReadonlySet<Connection>): void {
    this.bind(conn, connection, room);
    this.forgetSentEvents(connection, room.id);
    this.stopSpectating(connection, room.id, true);
    // A connection seated before and not now had its seat taken with its own
    // token: the room opened in a duplicated tab, or on a second device with
    // the same link and storage. If it is still there, it is told why its
    // board has stopped (it said nothing before 2026-12-10); one that had
    // died unnoticed is sent this line and no more.
    const now = this.seatedAt(room);
    for (const moved of before) {
      if (moved !== connection && !now.has(moved)) {
        moved.send({ type: "notice", roomId: room.id, message: SEAT_MOVED, sticky: true, code: "seat-moved" });
      }
    }
    if (room instanceof PendingRoom) this.broadcastPending(room);
    else {
      room.publish();
      // A frame a copy is holding back says nothing yet: the seat screens do.
      this.tellBystanders(room);
    }
  }

  /** Whether {@link broadcastPending} reaches `connection` at `room`: it is
   * seated there, its host, watching, or bound to it. A handler whose caller
   * it doesn't reach (one that never joined) answers that caller itself. */
  private hearsLobby(conn: ConnId, connection: Connection, room: PendingRoom): boolean {
    return (
      room.seatOf(connection) !== null ||
      room.unseatedHost() === connection ||
      this.boundRoom.get(conn) === room.id ||
      (this.spectators.get(room.id)?.has(connection) ?? false)
    );
  }

  private requireRoom(roomId: string): Room | PendingRoom {
    const room = this.manager.get(roomId);
    if (room === undefined) throw new Error(`no such room: ${roomId}`);
    // Bind this service to the room's frames if nobody has. Rooms this
    // manager promoted are wired at construction; one built by hand and served
    // through a bare manager (the repo-root `scratch.mjs` pattern) is wired
    // here instead. Idempotent, so it doesn't matter which came first.
    if (!(room instanceof PendingRoom)) room.onUpdate = this.broadcast;
    return room;
  }

  /** Like `requireRoom`, but for messages (`dispatch`/`pass-turn`/etc.) that
   * only make sense once the room's `Game` actually exists — a client
   * shouldn't be able to send these before its first `state` message arrives,
   * but this guards it with a clear error instead of a confusing crash if it
   * somehow does. */
  private requireActiveRoom(roomId: string): Room {
    const room = this.requireRoom(roomId);
    if (room instanceof PendingRoom) {
      throw new Error(`room ${roomId} hasn't started yet — still waiting on seats`);
    }
    return room;
  }

  /** The inverse of `requireActiveRoom` — for messages (`set-ready`/
   * `start-game`) that only make sense before the room's `Game` exists. */
  private requirePendingRoom(roomId: string): PendingRoom {
    const room = this.requireRoom(roomId);
    if (!(room instanceof PendingRoom)) {
      throw new Error(`room ${roomId} has already started`);
    }
    return room;
  }

  /** Promotes a ready `PendingRoom` and broadcasts the result, or reports why
   * not without taking the whole room down — a bad deck only surfaces here,
   * at promotion time (see `manager.promote`). Returns the new `Room` on
   * success so the caller can update its own bound room, or `null` if
   * promotion failed (the room is left pending). */
  /**
   * `room` as a table, if it can start as one: every person seated is
   * connected, and every connection there (the people, anyone watching, a
   * host who hasn't sat down, a page that came by the code and has no seat)
   * has said its page can hold a copy, all on one build. Otherwise `null`,
   * and the game starts here as a `Room`.
   */
  private tableFor(room: PendingRoom): TableOpening | null {
    const { saved } = room;
    if (saved === null && !room.isReady()) return null;
    const statuses = room.seatStatuses();
    const claims = room.claims();
    // A saved game starts without whoever of it isn't here.
    const people = statuses.filter((s) => !s.isBot && (saved === null || (s.claimed && s.online)));
    if (people.length === 0 || people.some((s) => !s.claimed || !s.online) || claims.length !== people.length) return null;
    const members = this.membersOf(room);
    const builds = members.map((c) => this.copyBuilds.get(c));
    if (builds.some((b) => b === undefined || b !== builds[0])) return null;
    const ids = members.map((c) => this.connIds.get(c));
    if (ids.some((id) => id === undefined)) return null;
    const idOf = (c: Connection): ConnId => this.connIds.get(c) as ConnId;
    if (saved !== null) return this.savedTable(room, saved, claims, idOf);
    let config;
    try {
      config = room.toGameConfig();
    } catch {
      return null; // `tryPromote` says why
    }
    return {
      id: room.id,
      recipe: {
        gameNumber: 1,
        config,
        firstPlayer: room.settings.firstPlayer,
        botSpeed: room.botSpeed,
        seats: statuses.map((s) => ({
          player: s.player,
          name: s.displayName,
          bot: s.isBot,
          ...(s.deck !== null ? { deck: s.deck.name } : {}),
        })),
      },
      people: claims.map((c) => ({ player: c.player, token: c.clientToken, conn: idOf(c.connection) })),
      // A page with no seat watches the table it was looking at: left out, it
      // sat on a waiting room that no longer exists.
      watchers: [...new Set(this.seatlessIn(room).map(idOf))],
      creator: claims.find((c) => room.isHost(c.connection))?.player ?? null,
    };
  }

  /** `saved`'s game as a table again. Whoever of it isn't here has a seat no
   * device holds: a stand-in bot plays it until they come by the room's link
   * and take it (`Tables.takeOver`), or are back with the token of a seat
   * they had claimed here. */
  private savedTable(
    room: PendingRoom,
    saved: SavedTable,
    claims: ReturnType<PendingRoom["claims"]>,
    idOf: (c: Connection) => ConnId,
  ): TableOpening {
    const here = new Map(claims.map((c) => [c.player, c]));
    const away = new Map(room.awayClaims().map((c) => [c.player, c]));
    const names = new Map(room.seatStatuses().map((s) => [s.player, s.displayName]));
    return {
      id: room.id,
      recipe: {
        ...saved.recipe,
        botSpeed: room.botSpeed,
        seats: saved.recipe.seats.map((s) => ({ ...s, name: names.get(s.player) ?? s.name })),
      },
      state: saved.state,
      people: saved.recipe.seats
        .filter((s) => !s.bot)
        .map(({ player }) => {
          const claim = here.get(player);
          return {
            player,
            token: claim?.clientToken ?? away.get(player)?.clientToken ?? `away-${freshIdSalt()}`,
            conn: claim === undefined ? null : idOf(claim.connection),
          };
        }),
      watchers: [...new Set(this.seatlessIn(room).map(idOf))],
      creator: claims.find((c) => room.isHost(c.connection))?.player ?? null,
    };
  }

  /** Every connection in `room`: the people seated, and those who aren't. */
  private membersOf(room: PendingRoom): Connection[] {
    return [...room.claims().map((c) => c.connection), ...this.seatlessIn(room)];
  }

  /** The connections in `room` with no seat: anyone watching, a host who
   * hasn't sat down, a page looking at the table. */
  private seatlessIn(room: PendingRoom): Connection[] {
    const unseated = room.unseatedHost();
    return [...this.spectatorsOf(room.id), ...(unseated !== null ? [unseated] : []), ...this.bystanders(room)];
  }

  /**
   * Whether `room` can't start as a table only because a page in it is still
   * loading what a copy needs: someone said `soon` lately, and everyone else
   * either can already or said the same.
   */
  private waitingOnAPage(room: PendingRoom): boolean {
    const now = Date.now();
    const soon = (c: Connection): boolean => {
      const said = this.copySoon.get(c);
      return said !== undefined && now - said < SOON_MS;
    };
    const members = this.membersOf(room);
    return members.some(soon) && members.every((c) => this.copyBuilds.has(c) || soon(c));
  }

  /**
   * Starts `room`'s game: as a table if every page in it can hold a copy, on
   * one build; else, with `wait`, held a few seconds where a page is still
   * getting there (`waitingOnAPage`); else as a `Room` here.
   */
  private startGame(conn: ConnId, connection: Connection, room: PendingRoom, wait: boolean): void {
    // Played on the players' own devices if every one of them can: the
    // host keeps the order from here, and this waiting room is done.
    const opening = this.outbox.tableStarted === undefined ? null : this.tableFor(room);
    if (opening !== null) {
      for (const member of [...opening.people.map((p) => p.conn), ...opening.watchers]) {
        if (member !== null) this.boundRoom.delete(member);
      }
      this.spectators.delete(room.id);
      this.outbox.tableStarted?.(opening);
      this.manager.remove(room.id);
      return;
    }
    if (wait && this.outbox.tableStarted !== undefined && this.waitingOnAPage(room)) {
      const timer = setTimeout(() => this.releaseStart(room.id, false), this.startHoldMs);
      timer.unref?.();
      this.heldStarts.set(room.id, { by: conn, timer });
      return;
    }
    if (room.saved !== null) {
      connection.send({
        type: "error",
        message:
          "This saved game is played on each player's own device, and someone's here can't: everyone should reload the page, then start again.",
      });
      return;
    }
    const activeRoom = this.tryPromote(connection, room);
    if (activeRoom !== null) this.boundRoom.set(conn, activeRoom.id);
  }

  /**
   * A held start goes ahead, if it still can: the wait ran out (`wait`
   * false: whatever the pages can do now decides), or a page said something
   * new (`wait` true: it may still be held for another). Dropped without a
   * word if the room has changed under it; the host can press start again.
   */
  private releaseStart(roomId: string, wait: boolean): void {
    const held = this.heldStarts.get(roomId);
    if (held === undefined) return;
    const room = this.manager.get(roomId);
    const connection = this.connections.get(held.by);
    if (!(room instanceof PendingRoom) || connection === undefined || !room.isHost(connection) || !room.allReady()) {
      clearTimeout(held.timer);
      this.heldStarts.delete(roomId);
      return;
    }
    if (wait && this.tableFor(room) === null && this.waitingOnAPage(room)) return;
    clearTimeout(held.timer);
    this.heldStarts.delete(roomId);
    this.startGame(held.by, connection, room, false);
  }

  private tryPromote(connection: Connection, room: PendingRoom): Room | null {
    try {
      // `promote` settles the new room and publishes its opening frame itself,
      // so there's nothing to broadcast to its seats here on the way out.
      const started = this.manager.promote(room.id);
      // A page with no seat gets no frames: it is told the waiting room it
      // was looking at is a game now (its seat screen offers to watch, and a
      // page that holds a seat's token takes the seat back). The opening
      // frame has told it already where this service was bound to the room.
      this.tellBystanders(started);
      return started;
    } catch (err) {
      connection.send({
        type: "error",
        message: `could not start the game: ${err instanceof Error ? err.message : String(err)}`,
      });
      this.broadcastPending(room);
      return null;
    }
  }

  /** The scenario builder serving `roomId`, or why there isn't one. */
  private requireBuilder(roomId: string): BuilderSession {
    if (!this.builderEnabled) throw new Error("this server wasn't started with --builder");
    const session = this.manager.builder(roomId);
    if (session === undefined) throw new Error(`room ${roomId} isn't a scenario builder`);
    // As `requireRoom` does: bind this service to the room's frames.
    session.room.onUpdate = this.broadcast;
    return session;
  }

  /** The tutorial serving `roomId`, or why there isn't one. Any server: a
   * tutorial room is part of the public site. */
  private requireTutorial(roomId: string): TutorialSession {
    const session = this.manager.tutorial(roomId);
    if (session === undefined) throw new Error(`room ${roomId} isn't a tutorial`);
    // As `requireRoom` does: bind this service to the room's frames.
    session.room.onUpdate = this.broadcast;
    return session;
  }

  private dispatch(conn: ConnId, connection: Connection, message: ClientMessage, roomId: string | undefined): void {
    const manager = this.manager;
    switch (message.type) {
      case "create-room": {
        if (message.saved !== undefined) {
          const saved = checkedSave(message.saved);
          const room = manager.createPending(saved.recipe.seats.length, {}, message.hostToken, roomId, saved);
          connection.send({ type: "room-created", roomId: room.id, seat: saved.seat });
          return;
        }
        // Two to four seats whatever a client sends: anything that isn't a
        // number counts as the default (`Math.max` made NaN of a string, and
        // a room with no seats of that).
        const asked = typeof message.players === "number" && Number.isFinite(message.players) ? message.players : 2;
        const numPlayers = Math.min(4, Math.max(2, Math.floor(asked)));
        // A room shuffles freshly unless its host pastes a seed in the
        // waiting room (`RoomSettings.seed`, which then deals instead): the
        // engine is deterministic, so a known seed knows every shuffle, but a
        // table's devices all hold the seed anyway and seeing hidden cards
        // isn't a concern here.
        const seed = Math.floor(Math.random() * 0x100000000);
        const room = manager.createPending(
          numPlayers,
          {
            seed,
            mulligans: true,
            rules: COMMANDER_RULES,
          },
          message.hostToken,
          roomId,
        );
        connection.send({ type: "room-created", roomId: room.id });
        return;
      }
      // A table is asked first (`Tables.message`): one that gets here has been
      // dropped, or its server restarted. Said nothing, the page stayed on
      // "Reconnecting…" until it was reloaded.
      case "table-join":
      case "table-rematch":
        throw new Error(`no such room: ${message.roomId}`);
      case "join-room": {
        const room = this.requireRoom(message.roomId);
        this.bind(conn, connection, room);
        this.forgetSentEvents(connection, room.id);
        room.bindHost(connection, message.hostToken);
        connection.send(this.joined(room, connection));
        // The host coming back takes the role back from whoever was
        // standing in, which everyone else's seat board shows.
        if (room instanceof PendingRoom) this.broadcastPending(room, connection);
        return;
      }
      case "claim-seat": {
        const room = this.requireRoom(message.roomId);
        const seatedBefore = this.seatedAt(room);
        try {
          requireSeatToken(message.clientToken);
          if (message.takeover === true && !(room instanceof PendingRoom)) {
            // A player's own "Take this seat" on a seat nobody is connected
            // to, in a game under way: the seat changes hands. (A waiting
            // room's seats aren't taken this way: the flag is nothing there.)
            room.takeOverSeat(message.seat, message.clientToken, connection);
          } else {
            room.claimSeat(
              message.seat,
              message.clientToken,
              connection,
              message.displayName,
              message.deck,
              message.ready,
            );
          }
        } catch (err) {
          // Rejected claim (seat taken by someone else, etc.) — tell the
          // client why *and* re-send the current seat list so its picker
          // isn't stuck on a stale view.
          connection.send({
            type: "error",
            message: err instanceof Error ? err.message : String(err),
          });
          connection.send(this.joined(room, connection));
          return;
        }
        this.satDown(conn, connection, room, seatedBefore);
        return;
      }
      case "take-seat": {
        const room = this.requireRoom(message.roomId);
        const seatedBefore = this.seatedAt(room);
        try {
          requireSeatToken(message.clientToken);
          if (room instanceof PendingRoom) {
            room.takeSeat(message.clientToken, connection, message.displayName, message.deck);
          } else {
            // The game started while this page was on its way to its seat (a
            // connection back as the host pressed Start, 2026-12-10): the
            // seat its token holds in the game is still its own. With none,
            // it is shown the game's seats, as any page that comes to one.
            const held = room.seatOfToken(message.clientToken);
            if (held === null) {
              connection.send(this.joined(room, connection));
              return;
            }
            room.claimSeat(held, message.clientToken, connection, message.displayName);
          }
        } catch (err) {
          connection.send({
            type: "error",
            message: err instanceof Error ? err.message : String(err),
          });
          connection.send(this.joined(room, connection));
          return;
        }
        this.satDown(conn, connection, room, seatedBefore);
        return;
      }
      case "add-bot": {
        const room = this.requireRoom(message.roomId);
        requireHost(room, connection, "add bots");
        room.addBot(message.seat, message.deck, message.displayName);
        // An active room already published a frame from inside `addBot`
        // (it settles), so only a pending one needs a push here.
        if (room instanceof PendingRoom) this.broadcastPending(room);
        // A caller who hasn't claimed a seat yet (still on the seat
        // picker) isn't in `connectedSeats()`, so the broadcast above
        // never reaches them — refresh their picker directly, same as a
        // rejected `claim-seat` does.
        if (room instanceof PendingRoom ? !this.hearsLobby(conn, connection, room) : room.seatOf(connection) === null) {
          connection.send(this.joined(room, connection));
        }
        return;
      }
      case "set-bot-deck": {
        const room = this.requireRoom(message.roomId);
        requireHost(room, connection, "choose a bot's deck");
        room.setBotDeck(message.seat, message.deck);
        // `setBotDeck` throws outright on an active room, so this is only
        // ever the pending case.
        if (!(room instanceof PendingRoom)) return;
        this.broadcastPending(room);
        // Same as `add-bot` above — a caller still on the seat picker
        // isn't in `connectedSeats()`, so refresh them directly.
        if (!this.hearsLobby(conn, connection, room)) connection.send(this.joined(room, connection));
        return;
      }
      case "add-seat":
      case "remove-seat": {
        // Sizing the table is a waiting-room decision by construction —
        // once there's a `Game`, its turn order is dealt and fixed.
        const room = this.requirePendingRoom(message.roomId);
        requireHost(room, connection, "change the table size");
        if (message.type === "add-seat") room.addSeat();
        else room.removeSeat(message.seat);
        this.broadcastPending(room);
        // Same as `add-bot` above: whoever resized the table may not hold a
        // seat here yet, so they aren't in `connectedSeats()` and the
        // broadcast above never reaches them.
        if (!this.hearsLobby(conn, connection, room)) connection.send(this.joined(room, connection));
        return;
      }
      case "fill-bots": {
        // A waiting room's by construction, like sizing the table: it adds
        // seats as well as filling them.
        const room = this.requirePendingRoom(message.roomId);
        requireHost(room, connection, "add bots");
        room.fillWithBots(message.decks);
        this.broadcastPending(room);
        // Same as `add-bot` above: a host who holds no seat isn't in
        // `connectedSeats()`, so the broadcast never reaches them.
        if (!this.hearsLobby(conn, connection, room)) connection.send(this.joined(room, connection));
        return;
      }
      case "set-ready": {
        const room = this.requirePendingRoom(message.roomId);
        room.setReady(connection, message.ready);
        this.broadcastPending(room);
        return;
      }
      case "spectate-room": {
        const room = this.requireRoom(message.roomId);
        if (room.seatOf(connection) !== null) throw new Error("you have a seat in this room — play it");
        this.stopSpectating(connection);
        let set = this.spectators.get(room.id);
        if (set === undefined) this.spectators.set(room.id, (set = new Set()));
        set.add(connection);
        this.forgetSentEvents(connection, room.id);
        if (room instanceof PendingRoom) {
          connection.send({ ...this.joined(room, connection), spectating: true });
          // Its seats are told someone is watching now (`spectators`).
          this.broadcastPending(room, connection);
        } else connection.send(this.spectatorFrame(room, connection));
        return;
      }
      case "leave-room": {
        // A spectator walking away from a game just stops watching.
        if (this.stopSpectating(connection, message.roomId) && !(manager.get(message.roomId) instanceof PendingRoom)) {
          return;
        }
        const leaving = this.requireRoom(message.roomId);
        if (!(leaving instanceof PendingRoom)) {
          // Out of a game under way without closing the tab ("Blitz again"):
          // gone from it as a closed tab is, the seat held for its token.
          // Refused instead (before 2026-12-10), the connection stayed in
          // the seat, "online" long after its socket closed.
          if (this.boundRoom.get(conn) === leaving.id) this.boundRoom.delete(conn);
          this.walkOut(connection, leaving.id);
          return;
        }
        const room = leaving;
        room.leave(connection);
        this.boundRoom.delete(conn);
        // The last person walking out of a waiting room — a host whose game
        // with bots alone moved into their browser (`client/src/lobby/
        // localStart.ts`), or who went back to the menu — closes it, with no
        // seat still held (a dropped player's included) and nobody watching:
        // left to the idle reaper it held a place under the room caps
        // (`admission.ts`) for half an hour.
        const empty =
          room.seatStatuses().every((s) => !s.claimed) &&
          room.unseatedHost() === null &&
          this.spectatorsOf(room.id).length === 0;
        if (empty) manager.remove(room.id);
        else this.broadcastPending(room);
        return;
      }
      case "start-game": {
        const room = this.requirePendingRoom(message.roomId);
        requireHost(room, connection, "start the game");
        if (!room.allReady()) {
          connection.send({ type: "error", message: "not everyone is ready yet" });
          return;
        }
        // Already starting, held for a page that is nearly able to hold a
        // copy: a second press changes nothing.
        if (this.heldStarts.has(room.id)) return;
        this.startGame(conn, connection, room, true);
        return;
      }
      case "rematch": {
        const room = this.requireActiveRoom(message.roomId);
        requireHost(room, connection, message.restart === true ? "restart the game" : "start a rematch");
        // Deals the new game and publishes its opening frame to every seat.
        this.boundRoom.set(conn, manager.rematch(room.id, { restart: message.restart === true }).id);
        return;
      }
      case "set-bot-speed": {
        const room = this.requireRoom(message.roomId);
        requireHost(room, connection, "set the bot speed");
        if (!["fast", "normal", "slow"].includes(message.speed)) {
          throw new Error(`unknown bot speed: ${String(message.speed)}`);
        }
        room.setBotSpeed(message.speed);
        if (room instanceof PendingRoom) this.broadcastPending(room);
        else room.publish();
        return;
      }
      case "set-room-settings": {
        const room = this.requirePendingRoom(message.roomId);
        requireHost(room, connection, "change the room settings");
        room.setSettings(message.settings ?? {});
        this.broadcastPending(room);
        return;
      }
      case "set-bots-paused": {
        const room = this.requireActiveRoom(message.roomId);
        requireHost(room, connection, "pause the bots");
        room.setBotsPaused(message.paused === true);
        room.publish();
        return;
      }
      case "step-bots": {
        const room = this.requireActiveRoom(message.roomId);
        requireHost(room, connection, "step the bots");
        room.stepBots();
        return;
      }
      // Each of these settles the room, and settling publishes its own
      // frame (one per bot action, in `"realtime"` pacing) — so none of
      // them broadcasts on the way out.
      case "dispatch": {
        this.requireActiveRoom(message.roomId).dispatch(connection, message.action);
        return;
      }
      case "set-pass-settings": {
        this.requireActiveRoom(message.roomId).setPassSettings(connection, message.settings);
        return;
      }
      case "set-permanent-preference": {
        this.requireActiveRoom(message.roomId).setPermanentPreference(connection, message.object, message.setting);
        return;
      }
      case "pay-preview": {
        // Asked as a card is hovered: an answer, never a frame.
        const previews = this.requireActiveRoom(message.roomId).paymentPreviewsFor(connection, message.actions);
        connection.send({ type: "pay-preview", roomId: message.roomId, key: message.key, previews });
        return;
      }
      case "concede": {
        this.requireActiveRoom(message.roomId).concede(connection);
        return;
      }
      case "take-back": {
        this.requireActiveRoom(message.roomId).takeBack(connection, message.turn);
        return;
      }
      case "bot-takeover": {
        this.requireActiveRoom(message.roomId).setBotTakeover(connection, message.on);
        return;
      }
      case "pass-turn": {
        this.requireActiveRoom(message.roomId).requestPassTurn(connection);
        return;
      }
      case "auto-pass": {
        this.requireActiveRoom(message.roomId).requestAutoPass(connection);
        return;
      }
      case "resolve-all": {
        this.requireActiveRoom(message.roomId).requestResolveAll(connection);
        return;
      }
      case "capture-list": {
        const log = this.requireCaptures(message.roomId, connection);
        connection.send({ type: "capture-list", entries: log.list() });
        return;
      }
      case "capture-options": {
        const log = this.requireCaptures(message.roomId, connection);
        connection.send({ type: "capture-options", id: message.id, ...log.options(message.id) });
        return;
      }
      case "capture-save": {
        const log = this.requireCaptures(message.roomId, connection);
        const file = log.save(message.id, message.expect, message.note ?? "", message.name);
        connection.send({ type: "capture-saved", file });
        return;
      }
      case "capture-report": {
        const log = this.requireCaptures(message.roomId, connection);
        const room = this.requireActiveRoom(message.roomId);
        const file = log.report(
          room.game.state,
          room.seatOf(connection),
          message.title ?? "",
          message.description ?? "",
          message.image,
        );
        connection.send({ type: "capture-saved", file });
        return;
      }
      case "builder-create": {
        if (!this.builderEnabled) throw new Error("this server wasn't started with --builder");
        const session = manager.createBuilder(message.hostToken, roomId);
        connection.send({ type: "room-created", roomId: session.id });
        return;
      }
      case "builder-update": {
        const session = this.requireBuilder(message.roomId);
        requireHost(session.room, connection, "change the board");
        session.update(message.spec);
        return;
      }
      case "builder-start": {
        const session = this.requireBuilder(message.roomId);
        requireHost(session.room, connection, "start play");
        session.start();
        return;
      }
      case "builder-stop": {
        const session = this.requireBuilder(message.roomId);
        requireHost(session.room, connection, "stop play");
        session.stop();
        return;
      }
      case "builder-snapshot": {
        const session = this.requireBuilder(message.roomId);
        requireHost(session.room, connection, "stop play");
        session.snapshot();
        return;
      }
      case "builder-seat": {
        this.requireBuilder(message.roomId).switchSeat(connection, message.seat);
        return;
      }
      case "tutorial-create": {
        // Only a lesson's id comes off the wire; an unknown one throws.
        const session = manager.createTutorial(
          message.lesson,
          typeof message.hostToken === "string" ? message.hostToken : undefined,
          roomId,
        );
        connection.send({ type: "room-created", roomId: session.id, seat: session.seat });
        return;
      }
      case "tutorial-next": {
        const session = this.requireTutorial(message.roomId);
        requireHost(session.room, connection, "move the lesson on");
        session.next(String(message.step));
        return;
      }
      case "tutorial-retry": {
        const session = this.requireTutorial(message.roomId);
        requireHost(session.room, connection, "rewind the lesson");
        session.retry();
        return;
      }
      case "ack": {
        // Purely a pacing signal, and one the client sends on its own
        // schedule — a stale room id here means the game is over or the
        // server restarted, which is nothing to report back about.
        const room = manager.get(message.roomId);
        if (room instanceof PendingRoom || room === undefined) return;
        room.ack(connection, message.seq);
        return;
      }
      case "event-deltas": {
        this.eventDeltas.add(connection);
        return;
      }
      case "table-capable": {
        if (message.soon === true) {
          // Not yet: a start in the next few seconds waits for it.
          this.copySoon.set(connection, Date.now());
          return;
        }
        this.copySoon.delete(connection);
        if (typeof message.build === "string" && message.build.length > 0 && message.build.length <= 100) {
          this.copyBuilds.set(connection, message.build);
        } else {
          // Taken back: the page's worker failed since it said so.
          this.copyBuilds.delete(connection);
        }
        // A start held for this page, or for another now that this one has
        // spoken, may go ahead.
        for (const roomId of [...this.heldStarts.keys()]) this.releaseStart(roomId, true);
        return;
      }
      case "resync": {
        // The client's log doesn't line up with what this connection was
        // sent: the frame that's current again, with the whole log, to it
        // alone — same `seq`, so it acks it as it would have the frame it
        // couldn't use. Nothing to send for a room with no game, or one
        // this connection isn't watching.
        const room = manager.get(message.roomId);
        if (room instanceof PendingRoom || room === undefined) return;
        this.forgetSentEvents(connection, room.id);
        const seat = room.connectedSeats().find((s) => s.connection === connection)?.seat;
        if (seat !== undefined) connection.send(this.seatFrame(room, seat, connection));
        else if (this.spectators.get(room.id)?.has(connection) === true) connection.send(this.spectatorFrame(room, connection));
        return;
      }
    }
  }
}
