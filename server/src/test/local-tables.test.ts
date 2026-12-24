/**
 * A table as a page's worker holds it (`docs/plans/replicated-rooms.md`,
 * step 4): a `LocalRoomHost` a device, each with its page, over the server's
 * real `Tables`. What the browser's worker does with `table-start` and the
 * rest (`client/src/local/room-worker.ts` calls exactly these methods), run
 * here in Node: the page is seated at its copy and plays it through the
 * messages it would send any room, a rematch and a rejoin deal a new copy
 * under the same code, an undo reaches the page as one frame and a notice,
 * and a copy that lost its place is dealt again from the table's log.
 *
 * Messages between devices and the server wait in queues, delivered by hand:
 * a copy may not be called back into while it is sending (`RoomCopy.sent`).
 */

import { describe, expect, it } from "vitest";
import { AutomaticController, COMMANDER_RULES, HeuristicBotController, answeringPlayer, stateDigest, triggerOrderSetting } from "engine";
import type { PlayerId } from "engine";
import type { ClientMessage, PassSettings, ServerMessage, TableRecipe } from "protocol";
import { cardRegistry } from "../card-registry.js";
import { SEATS } from "../decks.js";
import { LocalRoomHost } from "../local-host.js";
import { Room } from "../room.js";
import { DIGEST_EVERY } from "../table-copy.js";
import type { TableStart } from "../table-copy.js";
import { Tables } from "../tables.js";

const ROOM = "TABLE";
const PLAYS = 60_000;

type State = Extract<ServerMessage, { type: "state" }>;

interface Device {
  readonly conn: number;
  /** Its seat, or `null`: it watches. */
  readonly player: PlayerId | null;
  readonly token: string | null;
  readonly host: LocalRoomHost;
  /** Everything its page was sent. */
  readonly got: ServerMessage[];
  /** Sent to the server, not yet there. */
  readonly up: ClientMessage[];
  /** Sent by the server, not yet here. */
  readonly down: ServerMessage[];
  /** The page's own join, handed over with the next `table-start`. */
  join: ClientMessage | null;
  /** Every `table-start` it was dealt from, oldest first. */
  readonly starts: TableStart[];
}

function table(seats: readonly ("person" | "bot")[], options: { readonly watchers?: number; readonly seed?: number } = {}) {
  const players = seats.map((_, i) => SEATS[i].id);
  const recipe: TableRecipe = {
    gameNumber: 1,
    config: {
      seed: options.seed ?? 11,
      idSalt: "local-tables",
      mulligans: true,
      rules: COMMANDER_RULES,
      decks: players.map((player, i) => ({ player, cards: SEATS[i].cards, commanders: SEATS[i].commanders })),
    },
    firstPlayer: "random",
    botSpeed: "fast",
    seats: players.map((player, i) => ({ player, name: `Seat ${i + 1}`, bot: seats[i] === "bot", deck: SEATS[i].name })),
  };
  const devices: Device[] = [];
  const byConn = new Map<number, Device>();
  const tables = new Tables((conn, message) => byConn.get(conn)?.down.push(structuredClone(message)), { hostGraceMs: 0 });
  const device = (conn: number, player: PlayerId | null, token: string | null): Device => {
    const got: ServerMessage[] = [];
    const up: ClientMessage[] = [];
    const made: Device = {
      conn,
      player,
      token,
      got,
      up,
      down: [],
      join: null,
      starts: [],
      host: new LocalRoomHost((message) => got.push(structuredClone(message)), {
        pacing: "immediate",
        toServer: (message) => up.push(structuredClone(message)),
        tableRoom: { botController: (bot) => new HeuristicBotController(bot, cardRegistry()) },
      }),
    };
    // As a page says when its socket opens.
    made.host.message({ type: "event-deltas" });
    devices.push(made);
    byConn.set(conn, made);
    return made;
  };
  players.forEach((player, i) => {
    if (seats[i] === "person") device(i + 1, player, `token-${player}`);
  });
  for (let i = 0; i < (options.watchers ?? 0); i += 1) device(50 + i, null, null);

  /** One message from the server into `d`'s worker. */
  const toDevice = (d: Device): boolean => {
    const message = d.down.shift();
    if (message === undefined) return false;
    if (message.type === "table-start") {
      d.starts.push(message);
      d.host.table(message, { token: d.token, join: d.join });
      d.join = null;
    } else {
      d.host.tableMessage(message);
    }
    return true;
  };
  /** One message from `d` to the server. */
  const toServer = (d: Device): boolean => {
    const message = d.up.shift();
    if (message === undefined) return false;
    tables.message(d.conn, message);
    return true;
  };
  /** Everything delivered, until nothing is on its way. */
  const rest = (): void => {
    for (let i = 0; i < 200_000; i += 1) {
      let moved = false;
      for (const d of devices) moved = toServer(d) || moved;
      for (const d of devices) moved = toDevice(d) || moved;
      if (!moved) return;
    }
    throw new Error("the table never came to rest");
  };
  const roomOf = (d: Device): Room => {
    const room = d.host.service.manager.get(ROOM);
    if (!(room instanceof Room)) throw new Error(`device ${d.conn} holds no copy`);
    return room;
  };
  const digests = (): string[] => devices.map((d) => stateDigest(roomOf(d).game.state, { events: true }));
  const frames = (d: Device): State[] => d.got.filter((m): m is State => m.type === "state");
  /** The device whose person the game waits on, at rest; `null` when it is
   * over (a bot's move is made by the host's device as the table rests). */
  const waitingOn = (): Device | null => {
    const state = roomOf(devices[0]).game.state;
    if (state.result.over) return null;
    const asked = state.awaiting !== null ? state.awaiting.player : state.priority.holder;
    if (asked === null) return null;
    const answering = answeringPlayer(state, asked);
    return devices.find((d) => d.player === answering) ?? null;
  };
  /** The person at `d` answers as little as they may, through their page. */
  const move = (d: Device): void => {
    const room = roomOf(d);
    const state = room.game.state;
    const asked = state.awaiting !== null ? state.awaiting.player : state.priority.holder;
    if (asked === null) throw new Error("nobody is asked");
    d.host.message({ type: "dispatch", roomId: ROOM, action: new AutomaticController(asked).act(room.game.controllerView(asked)) });
  };
  /** Plays on from rest until the opening hands are kept and `ready` likes
   * who is asked; returns their device, the table at rest. */
  const playTo = (ready: (waiting: Device) => boolean = () => true): Device => {
    for (let i = 0; i < 800; i += 1) {
      rest();
      const waiting = waitingOn();
      if (waiting === null) break;
      if (roomOf(waiting).game.state.awaiting?.kind !== "mulligan" && ready(waiting)) return waiting;
      move(waiting);
    }
    throw new Error("the game never came to the position asked for");
  };
  const open = (): void => {
    tables.open({
      id: ROOM,
      recipe,
      people: devices.filter((d) => d.player !== null).map((d) => ({ player: d.player as PlayerId, token: d.token as string, conn: d.conn })),
      watchers: devices.filter((d) => d.player === null).map((d) => d.conn),
      creator: players[0],
    });
  };
  return { tables, devices, device, toDevice, toServer, rest, roomOf, digests, frames, waitingOn, move, playTo, open, players };
}

const errors = (d: Device): ServerMessage[] => d.got.filter((m) => m.type === "error");

/** What the first `seats` seats' decks are shown as in a game under way: the
 * name the recipe gives each, and its commanders (no printing was brought). */
const decksShown = (seats: number) =>
  SEATS.slice(0, seats).map((seat) => ({
    name: seat.name,
    commanders: (seat.commanders ?? []).map((name) => ({ name, printing: null })),
  }));

describe("a table in a page's worker", () => {
  it("seats each page at its own copy when the waiting room starts as a table", () => {
    const t = table(["person", "bot", "person"], { watchers: 1 });
    const [alice, carol, watcher] = t.devices;
    t.open();
    t.rest();

    for (const d of t.devices) expect(errors(d)).toEqual([]);
    // Each page's first word from its copy is a frame of its own seat: no
    // seat picker, no second join.
    const first = t.frames(alice)[0];
    expect(alice.got[0]).toBe(first);
    expect(first).toMatchObject({ roomId: ROOM, game: 1, seat: alice.player, eventsFrom: 0, canRematch: true });
    expect(first.artManifest?.length).toBeGreaterThan(0);
    expect(t.frames(carol)[0]).toMatchObject({ seat: carol.player });
    expect(t.frames(watcher)[0]).toMatchObject({ spectating: true, actions: [] });
    expect(watcher.got.some((m) => m.type === "room-joined")).toBe(false);

    // The host is the creator's device, and only its page is told so.
    expect(t.frames(alice).at(-1)?.isHost).toBe(true);
    expect(t.frames(carol).at(-1)?.isHost).toBe(false);
    // Every seat is someone's: the other person's is held and connected,
    // though no token or connection of theirs is in this copy.
    expect(t.frames(carol).at(-1)?.seats.map((s) => [s.claimed, s.online, s.isBot])).toEqual([
      [true, true, false],
      [false, false, true],
      [true, true, false],
    ]);
    // And every copy names each seat's deck, a bot's too: the name from the
    // table's recipe, the commanders from the game it dealt.
    for (const d of t.devices) expect(t.frames(d).at(-1)?.seats.map((s) => s.deck)).toEqual(decksShown(3));
    // One game, in three places; and nothing of a table is saved for a reload.
    expect(new Set(t.digests()).size).toBe(1);
    expect(alice.host.save()).toEqual([]);
    expect(t.tables.summaries()).toMatchObject([{ id: ROOM, connected: 2 }]);
  });

  it("plays a game through the pages' own messages, a bot's moves made on the host's device", () => {
    const t = table(["person", "bot", "person"]);
    const [alice, carol] = t.devices;
    t.open();
    let moves = 0;
    for (; moves < 150; moves += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();
    expect(moves).toBeGreaterThan(20);
    for (const d of t.devices) expect(errors(d)).toEqual([]);
    expect(new Set(t.digests()).size).toBe(1);
    // Only the host's device sent the bot's moves.
    const log = t.tables.summaries()[0];
    expect(log.inputs).toBeGreaterThan(moves);
    const state = t.roomOf(alice).game.state;
    expect(state.turn.number).toBeGreaterThan(1);
    // Each page's frames count up without a gap, and carry only what is new.
    for (const d of [alice, carol]) {
      const seqs = t.frames(d).map((f) => f.seq);
      expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
      expect(t.frames(d).at(-1)?.eventsFrom).toBeGreaterThan(0);
    }
  }, PLAYS);

  it("answers a page that came by the room's code, which takes its seat back by its token", () => {
    const t = table(["person", "person"]);
    const [alice, bob] = t.devices;
    t.open();
    t.playTo();
    const before = t.digests()[0];

    // Bob reloads: a new worker, a new connection, the same token.
    t.tables.close(bob.conn);
    const back = t.device(60, bob.player, bob.token);
    back.join = { type: "join-room", roomId: ROOM };
    t.tables.message(back.conn, { type: "table-join", roomId: ROOM, clientToken: bob.token as string });
    t.rest();

    // Dealt from the game as Alice's device holds it and the inputs since:
    // nothing of the log before that is sent, or played again.
    const start = back.starts.at(-1);
    expect(typeof start?.state).toBe("string");
    expect(start?.from).toBeGreaterThan(0);
    expect(start?.log.length).toBeLessThan(start?.from ?? 0);
    expect(start?.resync).toBeUndefined();
    // Its page's join is answered once the copy is dealt, the seat held for it.
    const joined = back.got.find((m) => m.type === "room-joined");
    expect(joined).toMatchObject({ roomId: ROOM, pending: false, seat: null });
    expect(joined?.type === "room-joined" && joined.seats.every((s) => s.claimed)).toBe(true);
    // The seats it is shown, with no place in the game yet, have their decks:
    // dealt from another device's state, the copy still reads the commanders.
    expect(joined?.type === "room-joined" && joined.seats.map((s) => s.deck)).toEqual(decksShown(2));
    expect(t.frames(back)).toEqual([]);
    // The page claims it with the token it kept, as it would a room's seat.
    back.host.message({ type: "claim-seat", roomId: ROOM, seat: bob.player as PlayerId, clientToken: bob.token as string });
    expect(errors(back)).toEqual([]);
    expect(t.frames(back).at(-1)).toMatchObject({ seat: bob.player, eventsFrom: 0 });
    expect(stateDigest(t.roomOf(back).game.state, { events: true })).toBe(before);
    // And everyone was told he went and came back.
    expect(alice.got.filter((m) => m.type === "state").at(-1)).toMatchObject({ seats: [{ online: true }, { online: true }] });

    // The game goes on from the new device.
    const stale = t.devices.indexOf(bob);
    t.devices.splice(stale, 1);
    for (let i = 0; i < 20; i += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();
    expect(new Set(t.digests()).size).toBe(1);
    expect(t.digests()[0]).not.toBe(before);
  }, PLAYS);

  it("deals a rematch into the same room: a new copy, the page still seated, frames counting on", () => {
    const t = table(["person", "person"]);
    const [alice, bob] = t.devices;
    t.open();
    t.playTo();
    const lastSeq = t.frames(bob).at(-1)?.seq ?? 0;
    const old = t.roomOf(bob);

    // The page's "rematch" goes to the table, not to the copy (`HybridSocket`).
    t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
    t.rest();
    for (const d of t.devices) expect(errors(d)).toEqual([]);
    expect(t.roomOf(bob)).not.toBe(old);
    const frame = t.frames(bob).at(-1);
    expect(frame).toMatchObject({ game: 2, seat: bob.player, eventsFrom: 0 });
    expect(frame?.seq).toBeGreaterThan(lastSeq);
    expect(frame?.view.turn.number).toBe(0);
    expect(new Set(t.digests()).size).toBe(1);
    t.playTo();
    expect(new Set(t.digests()).size).toBe(1);
  }, PLAYS);

  it("deals a rematch at the bot speed the host set during the game, not the waiting room's", () => {
    const t = table(["person", "bot", "person"]);
    const [alice] = t.devices;
    t.open();
    t.playTo();
    expect(t.frames(alice).at(-1)?.botSpeed).toBe("fast");
    alice.host.message({ type: "set-bot-speed", roomId: ROOM, speed: "slow" });
    expect(t.frames(alice).at(-1)?.botSpeed).toBe("slow");

    t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
    t.rest();
    expect(t.frames(alice).at(-1)).toMatchObject({ game: 2, isHost: true, botSpeed: "slow" });
    expect(t.roomOf(alice).botSpeed).toBe("slow");
    for (const d of t.devices) expect(errors(d)).toEqual([]);
  }, PLAYS);

  it("deals a rematch with a person gone: a stand-in bot plays their seat until they're back", () => {
    const t = table(["person", "person", "person"]);
    const [alice, bob, carol] = t.devices;
    t.open();
    t.playTo();

    // Carol closes her tab; Alice deals the next game without her.
    t.tables.close(carol.conn);
    t.devices.splice(t.devices.indexOf(carol), 1);
    t.rest();
    t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
    t.rest();
    for (const d of t.devices) expect(errors(d)).toEqual([]);
    expect(t.roomOf(alice).hasStandIn(carol.player as PlayerId)).toBe(true);
    expect(t.roomOf(bob).hasStandIn(carol.player as PlayerId)).toBe(true);

    // The opening hands are kept, hers by the stand-in: before it, the
    // table waited on her mulligan with nobody to answer it.
    for (let i = 0; i < 40; i += 1) {
      t.rest();
      if (t.roomOf(alice).game.state.awaiting?.kind !== "mulligan") break;
      const waiting = t.waitingOn();
      expect(waiting).not.toBeNull();
      if (waiting !== null) t.move(waiting);
    }
    expect(t.roomOf(alice).game.state.awaiting?.kind).not.toBe("mulligan");
    expect(new Set(t.digests()).size).toBe(1);

    // Carol's back, by her token: her seat is hers again on every copy.
    const back = t.device(61, carol.player, carol.token);
    back.join = { type: "join-room", roomId: ROOM };
    t.tables.message(back.conn, { type: "table-join", roomId: ROOM, clientToken: carol.token as string });
    t.rest();
    back.host.message({ type: "claim-seat", roomId: ROOM, seat: carol.player as PlayerId, clientToken: carol.token as string });
    t.rest();
    for (const d of [alice, bob]) expect(t.roomOf(d).hasStandIn(carol.player as PlayerId)).toBe(false);
    expect(t.roomOf(back).hasStandIn(carol.player as PlayerId)).toBe(false);
    expect(new Set(t.digests()).size).toBe(1);
  }, PLAYS);

  // Each copy knew of a stand-in only from its own deal, so one dealt again
  // mid-game had none. The host's plays them: once hers was dealt again, the
  // game stopped at the away person's next real choice.
  describe("a copy dealt again after the game began without a person", () => {
    /** `d`'s tab closes: its worker, and the copy in it, are gone. */
    const close = (t: ReturnType<typeof table>, d: Device): void => {
      t.tables.close(d.conn);
      t.devices.splice(t.devices.indexOf(d), 1);
      t.rest();
    };
    /** `d`'s person opens the game again in a new tab, by their seat's token. */
    const open = (t: ReturnType<typeof table>, d: Device): Device => {
      const back = t.device(d.conn + 60, d.player, d.token);
      back.join = { type: "join-room", roomId: ROOM };
      t.tables.message(back.conn, { type: "table-join", roomId: ROOM, clientToken: d.token as string });
      t.rest();
      back.host.message({ type: "claim-seat", roomId: ROOM, seat: d.player as PlayerId, clientToken: d.token as string });
      t.rest();
      return back;
    };
    /** The last person at `seats` closes their tab, and Alice deals the next
     * game without them: under way, the opening hands kept. */
    const dealtWithout = (...seats: ("person" | "bot")[]) => {
      const t = table(seats);
      const alice = t.devices[0];
      const gone = t.devices[t.devices.length - 1];
      t.open();
      t.playTo();
      close(t, gone);
      t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
      t.playTo();
      return { t, alice, gone, away: gone.player as PlayerId };
    };
    /** Plays `turns` more turns with whoever is there. */
    const playOn = (t: ReturnType<typeof table>, turns: number): void => {
      const until = t.roomOf(t.devices[0]).game.state.turn.number + turns;
      for (let i = 0; i < 600; i += 1) {
        t.rest();
        const { result, turn, priority, awaiting } = t.roomOf(t.devices[0]).game.state;
        if (result.over || turn.number >= until) break;
        const waiting = t.waitingOn();
        expect(waiting, `turn ${turn.number}, ${turn.step}: the game waits on ${awaiting?.player ?? priority.holder}`).not.toBeNull();
        if (waiting !== null) t.move(waiting);
      }
      expect(t.roomOf(t.devices[0]).game.state.turn.number).toBeGreaterThanOrEqual(until);
      expect(new Set(t.digests()).size).toBe(1);
      for (const d of t.devices) expect(errors(d)).toEqual([]);
    };

    it.each([
      ["from the whole log, nobody else there", ["person", "person"]],
      ["from another device's state", ["person", "person", "person"]],
    ] as const)("goes on with their stand-in bot: the host's, %s", (_how, seats) => {
      const { t, alice, away } = dealtWithout(...seats);
      close(t, alice);
      const back = open(t, alice);
      expect(back.starts.at(-1)?.from === 0).toBe(seats.length === 2);
      expect(t.frames(back).at(-1)).toMatchObject({ game: 2, isHost: true });
      playOn(t, 4);
      // Shown as it is on every device: a person's seat, away, a bot playing it.
      for (const d of t.devices) {
        expect(t.roomOf(d).hasStandIn(away)).toBe(true);
        expect(t.roomOf(d).seatStatuses().at(-1)).toMatchObject({ claimed: true, online: false, isBot: true });
      }
    }, PLAYS);

    it("goes on with their stand-in bot in place of a host's copy that lost its place, until they are back", () => {
      const { t, alice, gone, away } = dealtWithout("person", "person", "person");
      const [, bob] = t.devices;
      const old = t.roomOf(alice);
      alice.host.tableMessage({
        type: "table-input",
        roomId: ROOM,
        index: 9_999,
        from: bob.player as PlayerId,
        input: { kind: "concede", player: bob.player as PlayerId },
      });
      t.rest();
      // Dealt again on the same connection, what was set in the old copy in it.
      expect(t.roomOf(alice)).not.toBe(old);
      playOn(t, 4);
      for (const d of t.devices) expect(t.roomOf(d).hasStandIn(away)).toBe(true);

      open(t, gone);
      for (const d of t.devices) {
        expect(t.roomOf(d).hasStandIn(away)).toBe(false);
        expect(errors(d)).toEqual([]);
      }
      expect(new Set(t.digests()).size).toBe(1);
    }, PLAYS);

    it("leaves the seat to a person who has been back since", () => {
      const { t, alice, gone, away } = dealtWithout("person", "person", "person");
      const [, bob] = t.devices;
      close(t, open(t, gone));
      close(t, alice);
      const back = open(t, alice);
      for (const d of [bob, back]) expect(t.roomOf(d).hasStandIn(away)).toBe(false);
      expect(t.roomOf(back).seatStatuses().at(-1)).toMatchObject({ claimed: true, online: false, isBot: false });
    }, PLAYS);

    // Her device heard nothing of who came and went meanwhile, and took a
    // stand-in's going as its room's cue to play, on the game as it had stood.
    it.each([
      ["and is there", false],
      ["and has gone again", true],
    ])("leaves the seat to a person who came back while the host's connection was down, %s", (_now, again) => {
      const { t, alice, gone, away } = dealtWithout("person", "bot", "person", "person");
      const held = t.roomOf(alice);
      expect(held.hasStandIn(away)).toBe(true);
      // Alice moves with her connection down: the bot after her is another
      // device's to play until it's back.
      t.playTo((waiting) => waiting === alice);
      alice.host.serverDown();
      t.move(alice);
      close(t, alice);
      const back = open(t, gone);
      if (again) close(t, back);
      alice.up.length = 0;
      t.devices.push(alice);
      alice.host.serverUp();
      t.rest();
      // The same copy, carried on from where it stood.
      expect(t.roomOf(alice)).toBe(held);
      for (const d of t.devices) expect(t.roomOf(d).hasStandIn(away)).toBe(false);
      expect(new Set(t.digests()).size).toBe(1);
      for (const d of t.devices) expect(errors(d)).toEqual([]);
    }, PLAYS);

    it("seats none for a person who left a game they were dealt into", () => {
      const t = table(["person", "person", "person"]);
      const [alice, bob, carol] = t.devices;
      t.open();
      t.rest();
      // Gone before a card is played, or a hand kept.
      close(t, carol);
      close(t, alice);
      const back = open(t, alice);
      for (const d of [bob, back]) expect(t.roomOf(d).hasStandIn(carol.player as PlayerId)).toBe(false);
    }, PLAYS);
  });

  // 2026-12-10 (the user's call): a player back on another device takes over
  // the seat nobody is connected to.
  it("hands an away person's seat to another device that takes it over, the old device watching from then on", () => {
    const t = table(["person", "person"]);
    const [alice, bob] = t.devices;
    t.open();
    t.playTo();
    const before = t.digests()[0];

    // Bob's phone loses its connection for good, the page still open on it.
    bob.host.serverDown();
    t.tables.close(bob.conn);
    t.devices.splice(t.devices.indexOf(bob), 1);
    t.rest();

    // He opens the room's link on a laptop, which has no token of his. It is
    // dealt a copy to show the seats by: his own, with nobody in it.
    const laptop = t.device(60, bob.player, "token-laptop");
    laptop.join = { type: "join-room", roomId: ROOM };
    t.tables.message(laptop.conn, { type: "table-join", roomId: ROOM });
    t.rest();
    const joined = laptop.got.find((m) => m.type === "room-joined");
    expect(joined).toMatchObject({ roomId: ROOM, pending: false, seat: null });
    expect(joined?.type === "room-joined" && joined.seats.map((s) => [s.claimed, s.online])).toEqual([
      [true, true],
      [true, false],
    ]);
    // A copy's seats are other devices': the page can't sit in one by itself.
    laptop.host.message({ type: "claim-seat", roomId: ROOM, seat: bob.player as PlayerId, clientToken: "token-laptop" });
    expect(errors(laptop)).toMatchObject([{ message: "This seat is being played on another device now." }]);
    expect(t.frames(laptop)).toEqual([]);
    laptop.got.length = 0;

    // "Take this seat": asked of the table, which deals the laptop his seat.
    t.tables.message(laptop.conn, {
      type: "table-join",
      roomId: ROOM,
      clientToken: "token-laptop",
      take: bob.player as PlayerId,
    });
    t.rest();
    expect(errors(laptop)).toEqual([]);
    expect(t.frames(laptop).at(-1)).toMatchObject({ seat: bob.player, eventsFrom: 0 });
    expect(stateDigest(t.roomOf(laptop).game.state, { events: true })).toBe(before);
    expect(t.frames(alice).at(-1)?.seats.map((s) => [s.claimed, s.online])).toEqual([
      [true, true],
      [true, true],
    ]);

    // The game goes on from the laptop.
    for (let i = 0; i < 20; i += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();
    expect(new Set(t.digests()).size).toBe(1);
    expect(t.digests()[0]).not.toBe(before);

    // The phone finds its connection again. Its token holds no seat now: its
    // copy can't carry on as Bob's, and is dealt afresh to watch by.
    const old = t.roomOf(bob);
    t.devices.push(bob);
    bob.got.length = 0;
    bob.host.serverUp();
    t.rest();
    expect(errors(bob)).toEqual([]);
    expect(t.roomOf(bob)).not.toBe(old);
    expect(t.frames(bob).at(-1)).toMatchObject({ spectating: true, actions: [] });
    expect(new Set(t.digests()).size).toBe(1);
  }, PLAYS);

  it("ends the stand-in bot's turn at a seat taken over, on every copy", () => {
    const t = table(["person", "person", "person"]);
    const [alice, bob, carol] = t.devices;
    t.open();
    t.playTo();

    // Carol closes her tab; Alice deals the next game without her.
    t.tables.close(carol.conn);
    t.devices.splice(t.devices.indexOf(carol), 1);
    t.rest();
    t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
    t.rest();
    expect(t.roomOf(alice).hasStandIn(carol.player as PlayerId)).toBe(true);
    // Her seat reads as a person's who is away, a bot playing it: what the
    // seat screen offers to another device (it read as a bot's own).
    expect(t.roomOf(bob).seatStatuses()[2]).toMatchObject({ claimed: true, online: false, isBot: true });

    // She is back on another device, and takes her seat over.
    const laptop = t.device(61, carol.player, "token-laptop");
    t.tables.message(laptop.conn, {
      type: "table-join",
      roomId: ROOM,
      clientToken: "token-laptop",
      take: carol.player as PlayerId,
    });
    t.rest();
    for (const d of t.devices) expect(errors(d)).toEqual([]);
    expect(t.frames(laptop).at(-1)).toMatchObject({ seat: carol.player, game: 2 });
    for (const d of [alice, bob, laptop]) expect(t.roomOf(d).hasStandIn(carol.player as PlayerId)).toBe(false);
    expect(t.roomOf(bob).seatStatuses()[2]).toMatchObject({ claimed: true, online: true, isBot: false });
    expect(new Set(t.digests()).size).toBe(1);
    t.playTo();
    expect(new Set(t.digests()).size).toBe(1);
  }, PLAYS);

  it("shows an undo as one frame, marked as a game put in place of the last, and tells the person why", () => {
    const t = table(["person", "person", "person"], { seed: 32 });
    t.open();
    const mover = t.playTo();
    const [leaver, third] = t.devices.filter((d) => d !== mover);
    const shown = t.frames(mover).length;

    // The move is on the mover's board at once: one frame, no trip to the server.
    t.move(mover);
    expect(t.frames(mover).length).toBe(shown + 1);
    expect(t.frames(mover).at(-1)?.replaced).toBeUndefined();
    leaver.host.message({ type: "concede", roomId: ROOM });
    // The concession reaches the server first, and then the mover.
    while (t.toServer(leaver));
    while (t.toServer(mover));
    const before = t.frames(mover).length;
    // Up to and including the concession: the refusals of the mover's own
    // inputs come after it on the socket.
    while (mover.down[0]?.type !== "table-input") t.toDevice(mover);
    t.toDevice(mover);

    // One frame for the whole undo: the game as it stands, not the game put
    // back and then the concession.
    const since = t.frames(mover).slice(before);
    expect(since).toHaveLength(1);
    expect(since[0]).toMatchObject({ replaced: true, eventsFrom: 0 });
    expect(since[0].view.players[leaver.player as PlayerId].hasLost).toBe(true);
    expect(mover.got.filter((m) => m.type === "notice")).toEqual([
      { type: "notice", roomId: ROOM, message: expect.stringContaining(`${leaver.player} conceded just as you moved`) },
    ]);

    t.rest();
    expect(new Set(t.digests()).size).toBe(1);
    for (const d of [leaver, third]) {
      expect(d.got.filter((m) => m.type === "notice")).toEqual([]);
      expect(t.frames(d).some((f) => f.replaced === true)).toBe(false);
    }
    for (const d of t.devices) expect(errors(d)).toEqual([]);
  }, PLAYS);

  it("deals a copy that lost its place again from the table's log, without a word to the page", () => {
    const t = table(["person", "person"]);
    const [alice, bob] = t.devices;
    t.open();
    t.playTo();
    const old = t.roomOf(bob);
    const seq = t.frames(bob).at(-1)?.seq ?? 0;

    // An input that skips ahead of what this copy holds: it can't be right.
    bob.host.tableMessage({
      type: "table-input",
      roomId: ROOM,
      index: 9_999,
      from: alice.player as PlayerId,
      input: { kind: "concede", player: alice.player as PlayerId },
    });
    expect(bob.up).toEqual([{ type: "table-join", roomId: ROOM, clientToken: bob.token }]);
    t.rest();

    expect(t.roomOf(bob)).not.toBe(old);
    expect(errors(bob)).toEqual([]);
    expect(t.frames(bob).at(-1)).toMatchObject({ seat: bob.player, game: 1 });
    expect(t.frames(bob).at(-1)?.seq).toBeGreaterThan(seq);
    expect(new Set(t.digests()).size).toBe(1);
    // And it plays on.
    for (let i = 0; i < 12; i += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();
    expect(new Set(t.digests()).size).toBe(1);
  }, PLAYS);

  // A page sends its passing settings as a game opens and as they change: a
  // copy dealt again within a game was left without them, the page still
  // showing them on.
  describe("a copy dealt again within a game", () => {
    /** Throws `d`'s copy out of step, so that it is dealt afresh. */
    const dealAgain = (t: ReturnType<typeof table>, d: Device): void => {
      const old = t.roomOf(d);
      const [other] = t.devices.filter((each) => each !== d);
      d.host.tableMessage({
        type: "table-input",
        roomId: ROOM,
        index: 9_999,
        from: other.player as PlayerId,
        input: { kind: "concede", player: other.player as PlayerId },
      });
      t.rest();
      expect(t.roomOf(d)).not.toBe(old);
      expect(t.roomOf(d).gameNumber).toBe(old.gameNumber);
      expect(errors(d)).toEqual([]);
    };
    const settings = (over: Partial<PassSettings>): PassSettings => ({
      passToMain: false,
      passThroughCombat: false,
      skipManaOnly: false,
      skipAbilityOnly: false,
      stops: { mine: [], theirs: [] },
      ...over,
    });

    it("still stops its person where they set a stop", () => {
      const t = table(["person", "person"]);
      const [alice, bob] = t.devices;
      const him = bob.player as PlayerId;
      t.open();
      t.playTo();
      bob.host.message({ type: "set-pass-settings", roomId: ROOM, settings: settings({ stops: { mine: [], theirs: ["upkeep"] } }) });
      t.rest();
      dealAgain(t, bob);

      // On his turn he plays a land and presses Auto-pass: Alice's upkeep
      // comes next, with his land to tap, and he is asked there.
      const played = (): boolean =>
        t.roomOf(bob).game.state.zones.shared.battlefield.some((id) => t.roomOf(bob).game.state.objects[id].controller === him);
      for (let i = 0; i < 200 && !t.roomOf(bob).isAutoPassing(him); i += 1) {
        t.rest();
        const waiting = t.waitingOn();
        if (waiting === null) break;
        const offer = waiting === bob ? t.roomOf(bob).actionsFor(him).find((a) => a.kind === "play-land") : undefined;
        if (offer?.kind === "play-land") {
          bob.host.message({ type: "dispatch", roomId: ROOM, action: { type: "play-land", player: him, card: offer.card } });
        } else if (waiting === bob && played()) bob.host.message({ type: "auto-pass", roomId: ROOM });
        else t.move(waiting);
      }
      expect(t.roomOf(bob).isAutoPassing(him)).toBe(true);
      const asked = (): boolean => {
        const { turn, turnOrder, priority } = t.roomOf(bob).game.state;
        return turn.step === "upkeep" && turnOrder[turn.activePlayerIndex] === alice.player && priority.holder === him;
      };
      const turn = t.roomOf(bob).game.state.turn.number;
      for (let i = 0; i < 40 && !asked() && t.roomOf(bob).game.state.turn.number < turn + 2; i += 1) {
        t.rest();
        const waiting = t.waitingOn();
        if (waiting !== null && !asked()) t.move(waiting);
      }
      expect(asked()).toBe(true);
      expect(new Set(t.digests()).size).toBe(1);
    }, PLAYS);

    it("still passes what its person skips", () => {
      const t = table(["person", "person"]);
      const [alice] = t.devices;
      t.open();
      t.playTo();
      alice.host.message({ type: "set-pass-settings", roomId: ROOM, settings: settings({ skipManaOnly: true }) });
      t.rest();
      dealAgain(t, alice);
      expect(t.roomOf(alice).isSkippingManaOnly(alice.player as PlayerId)).toBe(true);
    }, PLAYS);

    it("keeps the host's bot speed and pause", () => {
      const t = table(["person", "bot", "person"]);
      const [alice] = t.devices;
      t.open();
      t.playTo();
      alice.host.message({ type: "set-bot-speed", roomId: ROOM, speed: "slow" });
      alice.host.message({ type: "set-bots-paused", roomId: ROOM, paused: true });
      dealAgain(t, alice);
      expect(t.frames(alice).at(-1)).toMatchObject({ isHost: true, botSpeed: "slow", botsPaused: true });
    }, PLAYS);

    // The role went while her connection was down, so her device hears of it
    // only as its copy is taken up again, whichever way that goes.
    it.each([
      ["carried on from where it stood", false],
      ["dealt again", true],
    ])("drops a pause with the host role, which is what could lift it: a copy %s", (_how, lost) => {
      const t = table(["person", "bot", "person"]);
      const [alice, carol] = t.devices;
      t.open();
      t.playTo();
      // Alice's tab closes: Carol hosts, and pauses the bots.
      t.tables.close(alice.conn);
      t.devices.splice(t.devices.indexOf(alice), 1);
      t.rest();
      carol.host.message({ type: "set-bots-paused", roomId: ROOM, paused: true });
      expect(t.frames(carol).at(-1)).toMatchObject({ isHost: true, botsPaused: true });
      const held = t.roomOf(carol);
      // Her connection drops, and Alice is back, the host again.
      t.tables.close(carol.conn);
      carol.host.serverDown();
      if (lost) {
        // And her copy had lost its place.
        carol.host.tableMessage({
          type: "table-input",
          roomId: ROOM,
          index: 9_999,
          from: alice.player as PlayerId,
          input: { kind: "concede", player: alice.player as PlayerId },
        });
      }
      carol.up.length = 0;
      const back = t.device(60, alice.player, alice.token);
      back.join = { type: "join-room", roomId: ROOM };
      t.tables.message(back.conn, { type: "table-join", roomId: ROOM, clientToken: alice.token as string });
      t.rest();
      expect(held.botsPaused).toBe(true);

      carol.host.serverUp();
      t.rest();
      expect(t.roomOf(carol) !== held).toBe(lost);
      expect(t.frames(carol).at(-1)).toMatchObject({ isHost: false, botsPaused: false });
      expect(errors(carol)).toEqual([]);
      expect(new Set(t.digests()).size).toBe(1);
    }, PLAYS);

    it("leaves a seat its player handed to a bot with the bot", () => {
      const t = table(["person", "person", "person"]);
      const [alice, bob, carol] = t.devices;
      t.open();
      t.playTo();
      carol.host.message({ type: "bot-takeover", roomId: ROOM, on: true });
      t.rest();
      dealAgain(t, carol);
      expect(t.roomOf(carol).isBotSeat(carol.player as PlayerId)).toBe(true);
      expect(t.frames(carol).at(-1)?.seats.find((s) => s.player === carol.player)).toMatchObject({ claimed: true, online: true, isBot: true });
      // The bot plays on for her: the game never waits on Carol.
      const turn = t.roomOf(alice).game.state.turn.number;
      for (let i = 0; i < 300 && t.roomOf(alice).game.state.turn.number < turn + 4; i += 1) {
        t.rest();
        const waiting = t.waitingOn();
        if (waiting === null) break;
        expect(waiting).not.toBe(carol);
        t.move(waiting);
      }
      t.rest();
      expect(new Set(t.digests()).size).toBe(1);
      // And it is hers to take back.
      carol.host.message({ type: "bot-takeover", roomId: ROOM, on: false });
      expect(t.roomOf(carol).isBotSeat(carol.player as PlayerId)).toBe(false);
      for (const d of [alice, bob, carol]) expect(errors(d)).toEqual([]);
    }, PLAYS);
  });

  it("puts a copy that holds another game right from the host's state, at the next place they compare", () => {
    const t = table(["person", "person", "person"]);
    const [alice, bob, carol] = t.devices;
    t.open();
    t.playTo();
    const drifted = (d: Device): ServerMessage[] => d.got.filter((m) => m.type === "notice" && m.message.includes("drifted"));
    const inputs = (): number => t.tables.summaries()[0].inputs;

    // Bob's device comes to hold a game the table doesn't, as a browser that
    // worked something out differently would.
    expect(bob.host.corruptTable(ROOM)).toBe(true);
    expect(new Set(t.digests()).size).toBe(2);
    const at = inputs();
    const dealt = bob.starts.length;
    for (let i = 0; i < 400 && drifted(bob).length === 0; i += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();

    // Noticed within one stretch between fingerprints, and dealt the host's.
    expect(drifted(bob)).toHaveLength(1);
    expect(inputs() - at).toBeLessThanOrEqual(2 * DIGEST_EVERY);
    expect(bob.starts).toHaveLength(dealt + 1);
    expect(bob.starts.at(-1)).toMatchObject({ resync: true, seat: bob.player });
    expect(typeof bob.starts.at(-1)?.state).toBe("string");
    expect(new Set(t.digests()).size).toBe(1);
    // Nobody else was touched, and the page was only told, not refused.
    for (const d of [alice, carol]) {
      expect(drifted(d)).toEqual([]);
      expect(d.starts).toHaveLength(1);
    }
    for (const d of t.devices) expect(errors(d)).toEqual([]);
    // The game goes on, the copies still one, through another comparison.
    const on = inputs();
    for (let i = 0; i < 400 && inputs() < on + 2 * DIGEST_EVERY; i += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();
    expect(new Set(t.digests()).size).toBe(1);
    expect(drifted(bob)).toHaveLength(1);
  }, PLAYS);

  it("takes the host's game for the table's: a host whose copy differs puts everyone else on it", () => {
    const t = table(["person", "person", "person"]);
    const [alice, bob, carol] = t.devices;
    t.open();
    t.playTo();
    const drifted = (d: Device): number => d.got.filter((m) => m.type === "notice" && m.message.includes("drifted")).length;
    const before = t.roomOf(alice).game.state.players[alice.player as PlayerId].life;
    alice.host.corruptTable(ROOM);
    for (let i = 0; i < 400 && (drifted(bob) === 0 || drifted(carol) === 0); i += 1) {
      t.rest();
      const waiting = t.waitingOn();
      if (waiting === null) break;
      t.move(waiting);
    }
    t.rest();
    // "Unless the host disagrees": hers is the game, a life up and all.
    expect([drifted(alice), drifted(bob), drifted(carol)]).toEqual([0, 1, 1]);
    expect(new Set(t.digests()).size).toBe(1);
    for (const d of t.devices) {
      expect(t.roomOf(d).game.state.players[alice.player as PlayerId].life).toBe(before + 1);
    }
  }, PLAYS);

  it("keeps the copy through a dropped connection, and sends what its person did meanwhile", () => {
    const t = table(["person", "person"]);
    const [alice, bob] = t.devices;
    t.open();
    const mover = t.playTo();
    const other = mover === alice ? bob : alice;
    const room = t.roomOf(mover);
    const logBefore = other.starts.length;
    const framesBefore = t.frames(mover).length;

    // The mover's connection drops (the server hasn't noticed yet): they
    // go on answering what the game asks of them, on their own copy.
    mover.host.serverDown();
    let made = 0;
    const asked = (): boolean => {
      const state = room.game.state;
      const player = state.awaiting !== null ? state.awaiting.player : state.priority.holder;
      return !state.result.over && player !== null && answeringPlayer(state, player) === mover.player;
    };
    while (made < 3 && asked()) {
      t.move(mover);
      made += 1;
    }
    expect(made).toBeGreaterThan(0);
    // Seen at once, with nothing from the server.
    expect(t.frames(mover).length).toBeGreaterThan(framesBefore);
    // What was sent went nowhere.
    expect(mover.up.filter((m) => m.type === "table-input").length).toBe(made);
    mover.up.length = 0;
    const behind = stateDigest(t.roomOf(other).game.state, { events: true });
    expect(stateDigest(room.game.state, { events: true })).not.toBe(behind);

    // Back: the table is asked for from where the copy stands, by its token.
    mover.host.serverUp();
    expect(mover.up).toMatchObject([{ type: "table-join", roomId: ROOM, clientToken: mover.token }]);
    expect((mover.up[0] as { from?: number }).from).toBeGreaterThanOrEqual(0);
    t.rest();

    // The same copy, never dealt again, its moves now everyone's.
    expect(t.roomOf(mover)).toBe(room);
    expect(mover.starts.at(-1)?.state).toBeUndefined();
    expect(errors(mover)).toEqual([]);
    expect(mover.got.filter((m) => m.type === "notice")).toEqual([]);
    expect(other.starts.length).toBe(logBefore);
    expect(new Set(t.digests()).size).toBe(1);
    // And the game goes on.
    const next = t.waitingOn();
    if (next !== null) {
      t.move(next);
      t.rest();
      expect(new Set(t.digests()).size).toBe(1);
    }
  }, PLAYS);

  it("takes back what was done with the connection down when the table moved on without it", () => {
    const t = table(["person", "person", "person"]);
    const [alice, bob, carol] = t.devices;
    t.open();
    const mover = t.playTo((waiting) => waiting !== alice);
    const leaver = mover === bob ? carol : bob;
    const room = t.roomOf(mover);

    mover.host.serverDown();
    t.move(mover);
    mover.up.length = 0;
    // Meanwhile someone concedes: it lands where the mover's move was made.
    leaver.host.message({ type: "concede", roomId: ROOM });
    // The mover's device hears none of it.
    for (let i = 0; i < 1000; i += 1) {
      let moved = false;
      for (const d of t.devices) moved = t.toServer(d) || moved;
      for (const d of t.devices) if (d !== mover) moved = t.toDevice(d) || moved;
      if (!moved) break;
    }
    mover.down.length = 0;

    mover.host.serverUp();
    t.rest();

    expect(t.roomOf(mover)).toBe(room);
    expect(errors(mover)).toEqual([]);
    expect(mover.got.filter((m) => m.type === "notice")).toEqual([
      { type: "notice", roomId: ROOM, message: expect.stringContaining("while this device was disconnected") },
    ]);
    expect(new Set(t.digests()).size).toBe(1);
    // The mover plays on, on the game as it stands.
    for (let i = 0; i < 6; i += 1) {
      const next = t.waitingOn();
      if (next === null) break;
      t.move(next);
      t.rest();
    }
    expect(new Set(t.digests()).size).toBe(1);
    for (const d of t.devices) expect(errors(d)).toEqual([]);
  }, PLAYS);

  it("deals the copy afresh when the game under the code is another by the time it is back", () => {
    const t = table(["person", "person"]);
    const [alice, bob] = t.devices;
    t.open();
    t.playTo();
    const room = t.roomOf(bob);
    bob.host.serverDown();
    // A rematch is dealt while Bob's device is away; it hears nothing of it.
    t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
    t.toDevice(alice);
    bob.down.length = 0;

    bob.host.serverUp();
    t.rest();
    expect(t.roomOf(bob)).not.toBe(room);
    expect(errors(bob)).toEqual([]);
    expect(t.frames(bob).at(-1)).toMatchObject({ game: 2, seat: bob.player });
    expect(new Set(t.digests()).size).toBe(1);
  }, PLAYS);

  // Until its device was dealt the new game, the copy of the old one took the
  // moves made in it for its own: played on the old board, or a place skipped
  // and the table asked for once more, which it is three times at most.
  it.each([
    ["at the next place of its own", 0],
    ["further on", 6],
  ])("plays no move of a rematch dealt while it was away in the game it holds: %s", (_where, further) => {
    const t = table(["person", "person", "person"]);
    const [alice, bob] = t.devices;
    const inputs = (): number => t.tables.summaries()[0].inputs;
    t.open();
    t.playTo();
    const held = t.roomOf(bob);
    const place = inputs() + further;
    bob.host.serverDown();
    t.tables.close(bob.conn);
    t.devices.splice(t.devices.indexOf(bob), 1);
    t.rest();
    // The rematch is played on without him, a message at a time, until its
    // next move is on its way to that place.
    t.tables.message(alice.conn, { type: "table-rematch", roomId: ROOM });
    const moving = (): Device | undefined => t.devices.find((d) => d.up[0]?.type === "table-input");
    for (let i = 0; i < 5_000 && (inputs() < place || moving() === undefined); i += 1) {
      if (t.devices.some((d) => t.toServer(d) || t.toDevice(d))) continue;
      const waiting = t.waitingOn();
      if (waiting === null) throw new Error("the game waits on nobody there");
      t.move(waiting);
    }
    expect(inputs()).toBe(place);

    // Bob's device is back, hears that the game is another and asks for it.
    bob.host.serverUp();
    t.toServer(bob);
    t.toDevice(bob);
    const asked = { type: "table-join", roomId: ROOM, clientToken: bob.token };
    expect(bob.up).toEqual([asked]);
    // The move lands before it is dealt.
    const shown = t.frames(bob).length;
    t.toServer(moving() as Device);
    expect(bob.down).toMatchObject([{ type: "table-input", index: place }]);
    t.toDevice(bob);
    expect(t.frames(bob).length).toBe(shown);
    expect(bob.up).toEqual([asked]);

    t.devices.push(bob);
    t.rest();
    expect(t.roomOf(bob)).not.toBe(held);
    expect(t.frames(bob).at(-1)).toMatchObject({ game: 2, seat: bob.player });
    expect(new Set(t.digests()).size).toBe(1);
    expect(errors(bob)).toEqual([]);
  }, PLAYS);

  // Asked for its state in that same moment, it said nothing, and the device
  // waiting for a game was dealt it only once the server had given up on this
  // one: three seconds, which nothing here waits.
  it("says it has no game to give another device, which is dealt the next one's at once", () => {
    const t = table(["person", "person", "person"]);
    const [alice, bob, carol] = t.devices;
    const away = (d: Device): void => {
      t.tables.close(d.conn);
      t.devices.splice(t.devices.indexOf(d), 1);
    };
    t.open();
    t.playTo();
    // The creator's connection goes, and Carol's tab: Bob deals the next.
    alice.host.serverDown();
    away(alice);
    away(carol);
    t.rest();
    t.tables.message(bob.conn, { type: "table-rematch", roomId: ROOM });
    t.playTo();
    // Both are back at once. Alice hosts again as soon as she is, so hers is
    // the device asked for the game Carol's needs, with the old game in it.
    t.devices.push(alice);
    alice.host.serverUp();
    t.toServer(alice);
    const back = t.device(61, carol.player, carol.token);
    back.join = { type: "join-room", roomId: ROOM };
    t.tables.message(back.conn, { type: "table-join", roomId: ROOM, clientToken: carol.token as string });
    expect(alice.down.find((m) => m.type === "table-start")).toMatchObject({ host: alice.player, recipe: { gameNumber: 2 } });
    expect(alice.down.some((m) => m.type === "table-state-wanted")).toBe(true);
    t.rest();
    expect(back.starts).toHaveLength(1);
    for (const d of t.devices) expect(errors(d)).toEqual([]);
    expect(new Set(t.digests()).size).toBe(1);
    expect(t.frames(alice).at(-1)).toMatchObject({ game: 2, isHost: true });
  }, PLAYS);

  // It asks for the table afresh, as a device that watches now, and until it
  // is dealt it holds the copy it played its seat with, some moves behind.
  it("plays none of the game on in a seat that is another device's by the time it is back", () => {
    const t = table(["person", "person", "person"]);
    const [, bob] = t.devices;
    t.open();
    t.playTo();
    // Bob's connection goes, and he takes his seat over on his phone.
    bob.host.serverDown();
    t.tables.close(bob.conn);
    t.devices.splice(t.devices.indexOf(bob), 1);
    const phone = t.device(70, bob.player, "token-phone");
    t.tables.message(phone.conn, { type: "table-join", roomId: ROOM, clientToken: "token-phone", take: bob.player as PlayerId });
    for (let i = 0; i < 4; i += 1) {
      t.rest();
      t.move(t.waitingOn() as Device);
    }
    t.rest();

    // The first device is back, and is told the seat isn't its own.
    bob.host.serverUp();
    t.toServer(bob);
    while (t.toDevice(bob));
    const asked = { type: "table-join", roomId: ROOM, clientToken: bob.token };
    expect(bob.up).toEqual([asked]);
    // A move is made before it is dealt.
    const mover = t.waitingOn() as Device;
    t.move(mover);
    while (t.toServer(mover));
    expect(bob.down[0]).toMatchObject({ type: "table-input" });
    t.toDevice(bob);
    expect(bob.up).toEqual([asked]);

    t.devices.push(bob);
    t.rest();
    expect(t.frames(bob).at(-1)).toMatchObject({ spectating: true });
    expect(new Set(t.digests()).size).toBe(1);
    expect(errors(bob)).toEqual([]);
  }, PLAYS);

  // Whether a player puts their own triggers in order is the game's to read,
  // so it goes round by the table's order; compared with what the game said
  // meanwhile, a change of mind was no change at all.
  it.each([
    ["the first change still on its way", false],
    ["with the connection down", true],
  ])("orders a player's triggers as they set it last, changed back %s", (_when, down) => {
    const t = table(["person", "person"]);
    const [, bob] = t.devices;
    t.open();
    t.playTo();
    const set = (orderTriggers: boolean): void => {
      const settings: PassSettings = {
        passToMain: false,
        passThroughCombat: false,
        skipManaOnly: true,
        skipAbilityOnly: true,
        stops: { mine: [], theirs: [] },
        orderTriggers,
      };
      bob.host.message({ type: "set-pass-settings", roomId: ROOM, settings });
    };
    if (down) {
      bob.host.serverDown();
      t.tables.close(bob.conn);
      bob.down.length = 0;
    }
    set(true);
    set(false);
    if (down) {
      bob.up.length = 0;
      bob.host.serverUp();
    }
    t.rest();
    for (const d of t.devices) expect(triggerOrderSetting(t.roomOf(d).game.state, bob.player as PlayerId)).toBe(false);
    set(true);
    t.rest();
    for (const d of t.devices) expect(triggerOrderSetting(t.roomOf(d).game.state, bob.player as PlayerId)).toBe(true);
    expect(errors(bob)).toEqual([]);
  }, PLAYS);

  it("lets go of the copy when the page leaves", () => {
    const t = table(["person", "person"]);
    const [alice] = t.devices;
    t.open();
    t.rest();
    expect(alice.host.hasTable(ROOM)).toBe(true);
    alice.host.leaveTable(ROOM);
    expect(alice.host.hasTable(ROOM)).toBe(false);
    expect(alice.host.service.manager.get(ROOM)).toBeUndefined();
  });
});
