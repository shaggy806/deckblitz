/**
 * `RoomService` without a socket: what it reports about its rooms
 * (`RoomEvent`s, which main uses to route and place them once rooms run on
 * worker threads), and its reaper.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { Game } from "engine";
import type { ClientMessage, ServerMessage } from "protocol";
import { RoomManager } from "../room-manager.js";
import { RoomService } from "../room-service.js";
import type { RoomEvent } from "../room-host.js";
import { Room } from "../room.js";
import { LEARN_COMMANDER } from "../tutorials/learn-commander.js";
import { ALICE, BOB, CAROL, SEATS } from "../decks.js";

function serviceWith(manager: RoomManager, options: ConstructorParameters<typeof RoomService>[2] = {}) {
  const events: RoomEvent[] = [];
  const sent: { conn: number; message: ServerMessage }[] = [];
  const service = new RoomService(
    manager,
    { send: (conn, message) => sent.push({ conn, message }), roomChanged: (event) => events.push(event) },
    options,
  );
  return { service, events, sent };
}

describe("RoomService room events", () => {
  it("follows a lobby from waiting to playing to finished, a rematch back to playing, and gone", () => {
    const manager = new RoomManager({ pacing: "immediate" });
    const { service, events, sent } = serviceWith(manager);
    service.handle(1, { type: "create-room", hostToken: "host" });
    const created = sent.find((s) => s.message.type === "room-created")?.message;
    if (created?.type !== "room-created") throw new Error("no room-created");
    const id = created.roomId;
    // Nobody seated yet: a full table of seats a bot could take.
    expect(events).toEqual([{ id, kind: "lobby", stage: "waiting", bots: 4 }]);

    service.handle(1, { type: "join-room", roomId: id, hostToken: "host" });
    service.handle(1, { type: "claim-seat", roomId: id, seat: ALICE, clientToken: "a", ready: true });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "waiting", bots: 3 });
    // A bot in a seat that could already have been one changes nothing.
    service.handle(1, { type: "add-bot", roomId: id, seat: BOB });
    expect(events).toHaveLength(2);
    service.handle(1, { type: "start-game", roomId: id });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "playing", bots: 1 });

    service.handle(1, { type: "dispatch", roomId: id, action: { type: "mulligan", player: ALICE, keep: true } });
    service.handle(1, { type: "concede", roomId: id });
    expect(sent.filter((s) => s.message.type === "error")).toEqual([]);
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "finished", bots: 1 });

    service.handle(1, { type: "rematch", roomId: id });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "playing", bots: 1 });

    // Each change once, however many frames came between.
    expect(events.map((e) => e.stage)).toEqual(["waiting", "waiting", "playing", "finished", "playing"]);

    manager.remove(id);
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "gone", bots: 0 });
  });

  it("counts the bots a waiting table could seat, then the ones playing", () => {
    const manager = new RoomManager({ pacing: "immediate" });
    const { service, events, sent } = serviceWith(manager);
    service.handle(1, { type: "create-room", hostToken: "host" });
    const created = sent.find((s) => s.message.type === "room-created")?.message;
    if (created?.type !== "room-created") throw new Error("no room-created");
    const id = created.roomId;

    service.handle(1, { type: "join-room", roomId: id, hostToken: "host" });
    service.handle(1, { type: "claim-seat", roomId: id, seat: ALICE, clientToken: "a", ready: true });
    expect(events.at(-1)?.bots).toBe(3);
    // A second person: one fewer seat a bot could take. A seat added to the
    // table is one the count already allowed for.
    service.handle(2, { type: "join-room", roomId: id });
    service.handle(2, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "b", ready: true });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "waiting", bots: 2 });
    service.handle(1, { type: "add-seat", roomId: id });
    service.handle(1, { type: "remove-seat", roomId: id, seat: CAROL });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "waiting", bots: 2 });

    // Two people and nobody else: a game with no bot in it.
    service.handle(1, { type: "start-game", roomId: id });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "playing", bots: 0 });

    // A seat handed to a bot is a bot playing; taken back, it isn't.
    service.handle(2, { type: "bot-takeover", roomId: id, on: true });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "playing", bots: 1 });
    service.handle(2, { type: "bot-takeover", roomId: id, on: false });
    expect(events.at(-1)).toEqual({ id, kind: "lobby", stage: "playing", bots: 0 });
    expect(sent.filter((s) => s.message.type === "error")).toEqual([]);
  });

  it("reports a tutorial, a builder and an adopted room by kind", () => {
    const manager = new RoomManager({ pacing: "immediate" });
    const { service, events, sent } = serviceWith(manager, { builder: true });
    service.handle(1, { type: "tutorial-create", lesson: LEARN_COMMANDER.id });
    service.handle(2, { type: "builder-create", hostToken: "dev" });
    const [tutorial, builder] = sent.filter((s) => s.message.type === "room-created").map((s) => {
      if (s.message.type !== "room-created") throw new Error("unreachable");
      return s.message.roomId;
    });
    const game = Game.create({
      seed: 1,
      decks: [ALICE, BOB].map((player) => ({ player, cards: Array(40).fill("Forest") as string[] })),
    });
    manager.adopt(new Room("DEVRM", game, { pacing: "immediate" }));
    expect(events).toEqual([
      // The lesson's scripted opponent is the tutorial's one bot.
      { id: tutorial, kind: "tutorial", stage: "playing", bots: 1 },
      { id: builder, kind: "builder", stage: "playing", bots: 0 },
      { id: "DEVRM", kind: "adopted", stage: "playing", bots: 0 },
    ]);
  });

  describe("reaping", () => {
    afterEach(() => vi.useRealTimers());

    it("reaps idle rooms on its own clock, reporting each gone, until stopped", () => {
      vi.useFakeTimers();
      const manager = new RoomManager();
      const { service, events } = serviceWith(manager, { reapIdleMs: 500, reapIntervalMs: 100 });
      const first = manager.createPending(2, { seed: 1 });
      vi.advanceTimersByTime(1_000);
      expect(manager.get(first.id)).toBeUndefined();
      expect(events.at(-1)).toEqual({ id: first.id, kind: "lobby", stage: "gone", bots: 0 });

      service.stop();
      const second = manager.createPending(2, { seed: 1 });
      vi.advanceTimersByTime(10_000);
      expect(manager.get(second.id)).toBe(second);
    });

    it("doesn't reap without both settings", () => {
      vi.useFakeTimers();
      const manager = new RoomManager();
      serviceWith(manager, { reapIdleMs: 500 });
      const room = manager.createPending(2, { seed: 1 });
      vi.advanceTimersByTime(60 * 60 * 1000);
      expect(manager.get(room.id)).toBe(room);
    });
  });
});

describe("RoomService create-room", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens two to four seats whatever a client sends for players", () => {
    const manager = new RoomManager({ pacing: "immediate" });
    const { service, sent } = serviceWith(manager);
    const seatsFor = (players: unknown): number => {
      sent.length = 0;
      service.handle(1, { type: "create-room", hostToken: "host", players } as never);
      const created = sent.find((s) => s.message.type === "room-created")?.message;
      if (created?.type !== "room-created") throw new Error("no room-created");
      service.handle(1, { type: "join-room", roomId: created.roomId, hostToken: "host" });
      const joined = sent.find((s) => s.message.type === "room-joined")?.message;
      if (joined?.type !== "room-joined") throw new Error("no room-joined");
      return joined.seats.length;
    };
    // Not a number at all (a string once made a room with no seats), or out of range.
    expect(["lots", {}, null, Number.NaN, undefined, 0, -5, 1].map(seatsFor)).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
    expect([3, 2.9, 4, 1e9].map(seatsFor)).toEqual([3, 2, 4, 4]);
  });

  it("takes no seed from the client, and salts every game's object ids", () => {
    const manager = new RoomManager({ pacing: "immediate" });
    const { service, sent } = serviceWith(manager);
    const createPending = vi.spyOn(manager, "createPending");
    const build = vi.spyOn(Game, "create");
    for (const conn of [1, 2]) {
      sent.length = 0;
      service.handle(conn, { type: "create-room", hostToken: `host-${conn}`, seed: 1 } as never);
      const created = sent.find((s) => s.message.type === "room-created")?.message;
      if (created?.type !== "room-created") throw new Error("no room-created");
      const roomId = created.roomId;
      service.handle(conn, { type: "join-room", roomId, hostToken: `host-${conn}` });
      service.handle(conn, { type: "claim-seat", roomId, seat: ALICE, clientToken: `token-${conn}`, ready: true });
      service.handle(conn, { type: "add-bot", roomId, seat: BOB });
      service.handle(conn, { type: "start-game", roomId });
      expect(sent.filter((s) => s.message.type === "error")).toEqual([]);
    }
    const seeds = createPending.mock.calls.map(([, config]) => config.seed);
    expect(seeds).toHaveLength(2);
    expect(seeds.every((seed) => seed === 1)).toBe(false);

    // Each game dealt from a lobby is given a salt of its own.
    const salts = build.mock.calls.map(([config]) => config.idSalt);
    expect(salts.length).toBeGreaterThanOrEqual(2);
    expect(salts.every((salt) => typeof salt === "string" && salt.length >= 8)).toBe(true);
    expect(new Set(salts).size).toBe(salts.length);
  });
});

// What players stumble into by accident (2026-12-10): a page with no seat, a
// watcher who sits down, a tab that goes from one room to the next.
describe("RoomService seats, watchers and the pages with neither", () => {
  /** A two-seat waiting room, connection 1 its host and in its first seat. */
  function lobby() {
    const manager = new RoomManager({ pacing: "immediate" });
    const { service, sent } = serviceWith(manager);
    service.handle(1, { type: "create-room", hostToken: "host" });
    const created = sent.find((s) => s.message.type === "room-created")?.message;
    if (created?.type !== "room-created") throw new Error("no room-created");
    const id = created.roomId;
    service.handle(1, { type: "join-room", roomId: id, hostToken: "host" });
    service.handle(1, { type: "take-seat", roomId: id, clientToken: "t1" });
    /** Every seat board `conn` has been sent since `sent` was last emptied. */
    const boards = (conn: number) =>
      sent.flatMap((s) => (s.conn === conn && s.message.type === "room-joined" ? [s.message] : []));
    const errors = () => sent.flatMap((s) => (s.message.type === "error" ? [s.message.message] : []));
    return { manager, service, sent, id, boards, errors };
  }

  it("shows a page with no seat the table as it changes, and tells it when the game starts", () => {
    const { manager, service, sent, id, boards } = lobby();
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    // A third page comes by the link and only looks.
    service.handle(3, { type: "join-room", roomId: id });
    sent.length = 0;
    service.handle(2, { type: "set-ready", roomId: id, ready: true });
    expect(boards(3)).toHaveLength(1);
    expect(boards(3)[0]).toMatchObject({ pending: true, seat: null });
    expect(boards(3)[0].seats.map((s) => s.ready)).toEqual([false, true]);

    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    sent.length = 0;
    service.handle(1, { type: "start-game", roomId: id });
    expect(manager.get(id)).toBeInstanceOf(Room);
    // No frame of a game it has no seat in: the seat screen of a game under way.
    expect(sent.filter((s) => s.conn === 3).map((s) => s.message.type)).toEqual(["room-joined"]);
    expect(boards(3)[0]).toMatchObject({ pending: false, seat: null });
  });

  it("answers a change to the table it refuses with one error, to whoever asked, and changes nothing", () => {
    const { manager, service, sent, id } = lobby();
    service.handle(1, { type: "add-seat", roomId: id });
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    service.handle(1, { type: "add-bot", roomId: id, seat: CAROL });
    const table = JSON.stringify(manager.get(id)?.seatStatuses());
    const deck = { cards: SEATS[3].cards, commanders: SEATS[3].commanders };
    const refused = (conn: number, message: ClientMessage, why: string): void => {
      sent.length = 0;
      service.handle(conn, message);
      expect(sent, `${message.type} from ${conn}`).toEqual([{ conn, message: { type: "error", message: why } }]);
    };
    refused(2, { type: "add-bot", roomId: id, seat: CAROL }, "only the host can add bots");
    refused(1, { type: "add-bot", roomId: id, seat: CAROL }, "seat carol already has a bot");
    refused(2, { type: "set-bot-deck", roomId: id, seat: CAROL, deck }, "only the host can choose a bot's deck");
    refused(1, { type: "set-bot-deck", roomId: id, seat: BOB, deck }, "seat bob isn't played by a bot");
    refused(2, { type: "add-seat", roomId: id }, "only the host can change the table size");
    refused(1, { type: "remove-seat", roomId: id, seat: ALICE }, "seat alice is claimed by a player");
    refused(2, { type: "fill-bots", roomId: id }, "only the host can add bots");
    // A page with no seat has nothing to ready.
    refused(3, { type: "set-ready", roomId: id, ready: true }, "claim a seat before readying up");
    expect(JSON.stringify(manager.get(id)?.seatStatuses())).toBe(table);

    for (const conn of [1, 2]) service.handle(conn, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "start-game", roomId: id });
    expect(manager.get(id)).toBeInstanceOf(Room);
    refused(1, { type: "set-bot-deck", roomId: id, seat: CAROL, deck }, "the game has already started — decks can't change now");
    refused(1, { type: "add-seat", roomId: id }, `room ${id} has already started`);
  });

  it("stops counting a watcher who sits down as watching, and sends them the table once", () => {
    const { service, sent, id, boards } = lobby();
    service.handle(2, { type: "spectate-room", roomId: id });
    expect(boards(1).at(-1)?.spectators).toBe(1);
    sent.length = 0;
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    expect(boards(2)).toHaveLength(1);
    expect(boards(2)[0].spectating).toBeUndefined();
    expect(boards(2)[0].seat).toBe(BOB);
    expect(boards(1).at(-1)?.spectators).toBeUndefined();
    // And they are gone from the room like anyone seated when they close.
    service.close(2);
    expect(boards(1).at(-1)?.seats.map((s) => s.claimed)).toEqual([true, false]);
  });

  it("takes a connection out of a game it leaves without closing: no longer in the seat, which stays its token's", () => {
    const { manager, service, sent, id, errors } = lobby();
    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "add-bot", roomId: id, seat: BOB });
    service.handle(1, { type: "start-game", roomId: id });
    const game = manager.get(id);
    if (!(game instanceof Room)) throw new Error("the game didn't start");
    expect(game.connectedSeats()).toHaveLength(1);
    sent.length = 0;
    // "Blitz again": out of the game, the tab still open.
    service.handle(1, { type: "leave-room", roomId: id });
    expect(errors()).toEqual([]);
    expect(game.connectedSeats()).toEqual([]);
    expect(game.seatStatuses()[0]).toMatchObject({ claimed: true, online: false });
    // Back with its token, as after any drop.
    service.handle(1, { type: "join-room", roomId: id, hostToken: "host" });
    service.handle(1, { type: "claim-seat", roomId: id, seat: ALICE, clientToken: "t1" });
    expect(errors()).toEqual([]);
    expect(game.connectedSeats()).toHaveLength(1);
  });

  it("keeps a connection in one room: bound to the next, it is gone from the last", () => {
    const { manager, service, sent, id, boards } = lobby();
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    // Connection 2 opens a room of its own without a word to this one.
    service.handle(2, { type: "create-room", hostToken: "host-2" });
    const created = sent.findLast((s) => s.message.type === "room-created")?.message;
    if (created?.type !== "room-created") throw new Error("no room-created");
    sent.length = 0;
    service.handle(2, { type: "join-room", roomId: created.roomId, hostToken: "host-2" });
    // Its seat here is open again, and the host is shown so.
    expect(boards(1).at(-1)?.seats.map((s) => s.claimed)).toEqual([true, false]);
    expect(manager.get(id)?.connectedSeats()).toHaveLength(1);

    // The same out of a game under way: the seat is held, nobody in it, and
    // nothing of the old room is left "online" once the socket closes.
    service.handle(2, { type: "take-seat", roomId: created.roomId, clientToken: "t3" });
    service.handle(2, { type: "set-ready", roomId: created.roomId, ready: true });
    service.handle(2, { type: "fill-bots", roomId: created.roomId });
    service.handle(2, { type: "start-game", roomId: created.roomId });
    const game = manager.get(created.roomId);
    if (!(game instanceof Room)) throw new Error("the game didn't start");
    service.handle(2, { type: "join-room", roomId: id });
    expect(game.connectedSeats()).toEqual([]);
    service.close(2);
    expect(game.connectedSeats()).toEqual([]);
    expect(manager.get(id)?.connectedSeats()).toHaveLength(1);

    // Nor does a connection go on watching the room it left for another.
    service.handle(3, { type: "join-room", roomId: id });
    service.handle(3, { type: "spectate-room", roomId: id });
    expect(boards(1).at(-1)?.spectators).toBe(1);
    sent.length = 0;
    service.handle(3, { type: "join-room", roomId: created.roomId });
    // The table it left is told so: nobody is watching now.
    expect(boards(1).length).toBeGreaterThan(0);
    expect(boards(1).at(-1)?.spectators).toBeUndefined();
    // A change at the table it left is none of its business now.
    sent.length = 0;
    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    expect(sent.filter((s) => s.conn === 3)).toEqual([]);
  });

  it("seats a page whose take-seat reaches a game that has started: its token's seat, or the game's seats to look at", () => {
    const { manager, service, sent, id, boards, errors } = lobby();
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    service.handle(2, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    // Bob's connection drops as the host presses Start: his seat is held.
    service.close(2);
    service.handle(1, { type: "start-game", roomId: id });
    const game = manager.get(id);
    if (!(game instanceof Room)) throw new Error("the game didn't start");
    expect(game.connectedSeats().map((s) => s.seat)).toEqual([ALICE]);
    sent.length = 0;
    // Back on a new connection, asking for a seat as it did in the waiting
    // room, which is what its page still thinks this is.
    service.handle(4, { type: "join-room", roomId: id });
    service.handle(4, { type: "take-seat", roomId: id, clientToken: "t2", displayName: "Bob" });
    expect(errors()).toEqual([]);
    expect(game.connectedSeats().map((s) => s.seat)).toEqual([ALICE, BOB]);
    const frame = sent.findLast((s) => s.conn === 4 && s.message.type === "state")?.message;
    expect(frame).toMatchObject({ type: "state", seat: BOB });
    // A page with no seat there is shown the game's seats, with no error.
    sent.length = 0;
    service.handle(5, { type: "join-room", roomId: id });
    service.handle(5, { type: "take-seat", roomId: id, clientToken: "a stranger" });
    expect(errors()).toEqual([]);
    expect(boards(5)).toHaveLength(2);
    expect(boards(5).at(-1)).toMatchObject({ pending: false, seat: null });
    expect(game.connectedSeats().map((s) => s.seat)).toEqual([ALICE, BOB]);
  });

  it("tells a connection whose seat is taken with its own token from another tab, in the waiting room and in a game", () => {
    const { manager, service, sent, id, boards } = lobby();
    const notices = (conn: number) =>
      sent.flatMap((s) => (s.conn === conn && s.message.type === "notice" ? [s.message.message] : []));
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    sent.length = 0;
    // The room opened in a duplicated tab: the same token, another connection.
    service.handle(3, { type: "join-room", roomId: id });
    service.handle(3, { type: "take-seat", roomId: id, clientToken: "t2" });
    expect(notices(2)).toHaveLength(1);
    expect(notices(3)).toEqual([]);
    expect(notices(1)).toEqual([]);
    // The tab moved aside is shown the board, in no seat; the new one, in Bob's.
    expect(boards(2).at(-1)).toMatchObject({ pending: true, seat: null });
    expect(boards(3).at(-1)).toMatchObject({ pending: true, seat: BOB });
    // Sitting down again in the seat a connection already has moves nobody.
    sent.length = 0;
    service.handle(3, { type: "take-seat", roomId: id, clientToken: "t2" });
    expect(notices(2).concat(notices(3))).toEqual([]);

    service.handle(3, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "start-game", roomId: id });
    expect(manager.get(id)).toBeInstanceOf(Room);
    sent.length = 0;
    // The game opened on a second device with the same link and token.
    service.handle(6, { type: "join-room", roomId: id });
    service.handle(6, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t2" });
    expect(notices(3)).toHaveLength(1);
    expect(notices(6)).toEqual([]);
    expect(sent.findLast((s) => s.conn === 6 && s.message.type === "state")?.message).toMatchObject({ seat: BOB });
  });

  it("refuses a seat asked for with a token that is no string, or empty, and leaves the room as it was", () => {
    const { manager, service, sent, id, boards, errors } = lobby();
    service.handle(2, { type: "join-room", roomId: id });
    for (const bad of [undefined, null, 7, {}, [], "", true]) {
      sent.length = 0;
      service.handle(2, { type: "take-seat", roomId: id, clientToken: bad as never });
      expect(errors(), `take-seat with ${JSON.stringify(bad)}`).toEqual(["a seat is claimed with a token"]);
      // Shown the board, in no seat, and no seat was added for them.
      expect(boards(2).at(-1)).toMatchObject({ seat: null });
      expect(boards(2).at(-1)?.seats.map((s) => s.claimed)).toEqual([true, false]);

      sent.length = 0;
      service.handle(2, { type: "claim-seat", roomId: id, seat: BOB, clientToken: bad as never });
      expect(errors(), `claim-seat with ${JSON.stringify(bad)}`).toEqual(["a seat is claimed with a token"]);
      expect(boards(2).at(-1)?.seats.map((s) => s.claimed)).toEqual([true, false]);
    }
    expect(manager.get(id)?.connectedSeats()).toHaveLength(1);
    // A token of their own seats them like anyone.
    sent.length = 0;
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    expect(errors()).toEqual([]);
    expect(boards(2).at(-1)).toMatchObject({ seat: BOB });

    // And in a game under way: no seat there is found by a token like that.
    service.handle(2, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "start-game", roomId: id });
    const game = manager.get(id);
    if (!(game instanceof Room)) throw new Error("the game didn't start");
    service.handle(3, { type: "join-room", roomId: id });
    sent.length = 0;
    service.handle(3, { type: "take-seat", roomId: id, clientToken: null as never });
    service.handle(3, { type: "claim-seat", roomId: id, seat: BOB, clientToken: 7 as never });
    expect(errors()).toEqual(["a seat is claimed with a token", "a seat is claimed with a token"]);
    expect(game.connectedSeats().map((s) => s.seat)).toEqual([ALICE, BOB]);
    expect(sent.some((s) => s.conn === 3 && s.message.type === "state")).toBe(false);
  });

  // 2026-12-10 (the user's call): a player back on another device, where the
  // seat's token didn't come with them, takes their seat over once nobody is
  // connected to it. Asked by the page on the player's confirm (`takeover`).
  it("hands a seat nobody is connected to over to a page that asks to take it, and shows the seat screen who comes and goes", () => {
    const { manager, service, sent, id, boards, errors } = lobby();
    service.handle(2, { type: "take-seat", roomId: id, clientToken: "t2" });
    service.handle(2, { type: "set-ready", roomId: id, ready: true });
    service.handle(1, { type: "set-ready", roomId: id, ready: true });
    // In a waiting room the flag is nothing: a seat there is its token's.
    service.handle(3, { type: "join-room", roomId: id });
    sent.length = 0;
    service.handle(3, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t3", takeover: true });
    expect(errors()).toEqual([expect.stringMatching(/already claimed/)]);
    service.handle(1, { type: "start-game", roomId: id });
    const game = manager.get(id);
    if (!(game instanceof Room)) throw new Error("the game didn't start");
    const online = (conn: number) => boards(conn).map((b) => b.seats.map((s) => s.online));

    // Connection 3 is on the game's seat screen. Bob is at his seat: no.
    sent.length = 0;
    service.handle(3, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t3", takeover: true });
    expect(errors()).toEqual(["That seat's player is connected again, so it can't be taken over."]);
    expect(game.seatOfToken("t2")).toBe(BOB);
    expect(boards(3).at(-1)).toMatchObject({ pending: false, seat: null });

    // Bob's tab closes: the seat screen is shown the seat nobody is in, with
    // no frame to say so. He is back by his token, and gone again.
    sent.length = 0;
    service.close(2);
    expect(online(3)).toEqual([[true, false]]);
    service.handle(4, { type: "join-room", roomId: id });
    sent.length = 0;
    service.handle(4, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t2" });
    expect(errors()).toEqual([]);
    expect(online(3)).toEqual([[true, true]]);
    sent.length = 0;
    service.close(4);
    expect(online(3)).toEqual([[true, false]]);

    // A plain claim of the seat by another token is refused as ever...
    sent.length = 0;
    service.handle(3, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t3" });
    expect(errors()).toEqual([expect.stringMatching(/already claimed/)]);
    expect(game.connectedSeats().map((s) => s.seat)).toEqual([ALICE]);
    // ...and one that says it takes the seat over gets it: frames of the seat.
    sent.length = 0;
    service.handle(3, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t3", takeover: true });
    expect(errors()).toEqual([]);
    expect(game.connectedSeats().map((s) => s.seat)).toEqual([ALICE, BOB]);
    expect(game.seatOfToken("t3")).toBe(BOB);
    const frames = (conn: number) => sent.flatMap((s) => (s.conn === conn && s.message.type === "state" ? [s.message] : []));
    expect(frames(3).at(-1)).toMatchObject({ seat: BOB });
    expect(frames(1).at(-1)?.seats.map((s) => [s.claimed, s.online])).toEqual([
      [true, true],
      [true, true],
    ]);

    // The tab that held the seat, back with its token: told where the seat
    // went in words a player can read, and shown the game's seats.
    service.handle(5, { type: "join-room", roomId: id });
    sent.length = 0;
    service.handle(5, { type: "claim-seat", roomId: id, seat: BOB, clientToken: "t2" });
    expect(errors()).toEqual(["This seat is being played on another device now."]);
    expect(boards(5).at(-1)).toMatchObject({ pending: false, seat: null });
    expect(game.seatOfToken("t3")).toBe(BOB);
    expect(sent.some((s) => s.conn === 5 && s.message.type === "state")).toBe(false);
  });
});
