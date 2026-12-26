/** A game with friends in it, saved on one of their devices and played on:
 * the save (`LocalRoomHost.saveGame` of a copy), its waiting room
 * (`create-room`'s `saved`) and the table it starts as. */

import { describe, expect, it } from "vitest";
import { HeuristicBotController, stateDigest } from "engine";
import type { PlayerId } from "engine";
import type { ClientMessage, ServerMessage } from "protocol";
import { cardRegistry } from "../card-registry.js";
import { ALICE, BOB } from "../decks.js";
import { LocalRoomHost } from "../local-host.js";
import { RoomManager } from "../room-manager.js";
import { RoomService } from "../room-service.js";
import { Room } from "../room.js";
import { readSavedGame } from "../saved-game.js";
import type { TableStart } from "../table-copy.js";
import { Tables } from "../tables.js";

const CAROL = "carol" as PlayerId;

/** The server, and devices with a worker each; every message by hand. */
function site() {
  const pages = new Map<number, ReturnType<typeof page>>();
  const queue: (() => void)[] = [];
  const toPage = (conn: number, message: ServerMessage): void => {
    const copy = structuredClone(message);
    queue.push(() => pages.get(conn)?.fromServer(copy));
  };
  const kept: unknown[] = [];
  const tables = new Tables(toPage, { hostGraceMs: 0, keep: { build: "t", record: (r: unknown) => kept.push(r) } as never });
  const service = new RoomService(new RoomManager({}), { send: toPage, tableStarted: (opening) => tables.open(opening) });
  const toServer = (conn: number, message: ClientMessage): void => {
    const copy = structuredClone(message);
    queue.push(() => {
      const roomId = "roomId" in copy ? copy.roomId : undefined;
      if (roomId !== undefined && tables.has(roomId)) tables.message(conn, copy);
      else service.handle(conn, copy);
    });
  };
  const rest = (): void => {
    for (let i = 0; i < 100_000 && queue.length > 0; i += 1) queue.shift()!();
    expect(queue).toEqual([]);
  };
  function page(conn: number, token: string) {
    const got: ServerMessage[] = [];
    const host = new LocalRoomHost((m) => got.push(structuredClone(m)), {
      pacing: "immediate",
      toServer: (m) => toServer(conn, m),
      tableRoom: { botController: (bot) => new HeuristicBotController(bot, cardRegistry()) },
    });
    host.message({ type: "event-deltas" });
    const last = <T extends ServerMessage["type"]>(type: T) =>
      got.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type).at(-1);
    const made = {
      got,
      host,
      last,
      token,
      say: (m: ClientMessage) => {
        toServer(conn, m);
        rest();
      },
      fromServer: (m: ServerMessage) => {
        if (m.type === "table-start") host.table(m as TableStart, { token: (m as TableStart).seat === null ? null : token, join: null });
        else if (m.type.startsWith("table-")) host.tableMessage(m);
        else got.push(m);
      },
      room: (roomId: string): Room => host.service.manager.get(roomId) as Room,
      errors: () => got.filter((m) => m.type === "error"),
    };
    pages.set(conn, made);
    toServer(conn, { type: "table-capable", build: "one" });
    return made;
  }
  return { page, rest, tables, kept, service, drop: (conn: number) => { pages.delete(conn); tables.close(conn); service.close(conn); } };
}

/** Alice and Bob with a bot, their hands kept. */
function begun() {
  const s = site();
  const alice = s.page(1, "a");
  const bob = s.page(2, "b");
  alice.say({ type: "create-room", players: 3, hostToken: "h" });
  const { roomId } = alice.last("room-created")!;
  alice.say({ type: "join-room", roomId, hostToken: "h" });
  bob.say({ type: "join-room", roomId });
  alice.say({ type: "claim-seat", roomId, seat: ALICE, clientToken: "a", displayName: "Ann", ready: true });
  bob.say({ type: "claim-seat", roomId, seat: BOB, clientToken: "b", displayName: "Rob", ready: true });
  alice.say({ type: "add-bot", roomId, seat: CAROL });
  alice.say({ type: "start-game", roomId });
  expect(s.tables.has(roomId)).toBe(true);
  for (const [p, player] of [[alice, ALICE], [bob, BOB]] as const) {
    p.host.message({ type: "dispatch", roomId, action: { type: "mulligan", player, keep: true } });
    s.rest();
  }
  return { ...s, alice, bob, roomId };
}

const digest = (room: Room): string => stateDigest(room.game.state);

describe("a saved game with friends in it", () => {
  it("is saved by anyone seated, and opens as a waiting room of its seats, then as the same game", () => {
    const old = begun();
    expect(old.alice.errors()).toEqual([]);
    const text = old.bob.host.saveGame(old.roomId, null)!;
    const file = readSavedGame(text);
    expect(file.players.filter((p) => !p.bot).map((p) => p.name).sort()).toEqual(["Ann", "Rob"]);
    expect(file.players[file.me].name).toBe("Rob");
    expect(text).not.toContain('"clientToken":"b"');

    const now = site();
    const rob = now.page(7, "r2");
    const ann = now.page(8, "a2");
    rob.host.loadGame(text, "r2");
    now.rest();
    const { roomId, seat } = rob.last("room-created")!;
    expect(seat).toBe(BOB);
    expect([...rob.host.service.manager.all()]).toEqual([]);
    rob.say({ type: "join-room", roomId, hostToken: "r2" });
    rob.say({ type: "claim-seat", roomId, seat: BOB, clientToken: "r2", displayName: "Rob", ready: true });
    ann.say({ type: "join-room", roomId });
    const board = ann.last("room-joined")!;
    expect(board.saved).toEqual({ turn: file.turn, round: file.round });
    expect(board.seats.map((x) => [x.player, x.displayName, x.claimed, x.isBot])).toEqual([
      [ALICE, "Ann", false, false],
      [BOB, "Rob", true, false],
      [CAROL, expect.any(String), false, true],
    ]);
    ann.say({ type: "claim-seat", roomId, seat: ALICE, clientToken: "a2", displayName: "Ann", ready: true });
    rob.say({ type: "start-game", roomId });
    expect([...rob.errors(), ...ann.errors()]).toEqual([]);
    expect(rob.room(roomId).game.state.turn).toEqual(old.bob.room(old.roomId).game.state.turn);
    expect(digest(rob.room(roomId))).toBe(digest(ann.room(roomId)));
    expect(ann.last("state")!.seat).toBe(ALICE);
    // Saved again, by whoever opened it, it is the same save.
    expect(readSavedGame(rob.host.saveGame(roomId, null)!).id).toBe(file.id);
    // They play a while, then everyone's tab closes. Whoever comes next is
    // dealt the save and every move since, with no device there to ask.
    for (let i = 0; i < 40; i += 1) {
      for (const [p, player] of [[rob, BOB], [ann, ALICE]] as const) {
        if (!p.last("state")!.actions.some((x) => x.kind === "pass-priority")) continue;
        p.host.message({ type: "dispatch", roomId, action: { type: "pass-priority", player } });
        now.rest();
      }
    }
    const reached = rob.room(roomId).game.state;
    expect(reached.eventLog.length).toBeGreaterThan(file.room.state.eventLog.length);
    expect(digest(ann.room(roomId))).toBe(stateDigest(reached));
    now.drop(7);
    now.drop(8);
    now.rest();
    const again = now.page(9, "nobody");
    again.say({ type: "table-join", roomId });
    expect(digest(again.room(roomId))).toBe(stateDigest(reached));
    expect(again.errors()).toEqual([]);
  });

  it("starts without a friend, a bot in their seat until they take it", () => {
    const old = begun();
    const now = site();
    const ann = now.page(1, "a2");
    ann.host.loadGame(old.alice.host.saveGame(old.roomId, null)!, "a2");
    now.rest();
    const { roomId } = ann.last("room-created")!;
    ann.say({ type: "join-room", roomId, hostToken: "a2" });
    ann.say({ type: "claim-seat", roomId, seat: ALICE, clientToken: "a2", ready: true });
    ann.say({ type: "start-game", roomId });
    expect(ann.errors()).toEqual([]);
    expect(ann.room(roomId).hasStandIn(BOB)).toBe(true);
    const rob = now.page(2, "r2");
    rob.say({ type: "table-join", roomId, clientToken: "r2", take: BOB });
    expect(rob.errors()).toEqual([]);
    expect(rob.last("state")!.seat).toBe(BOB);
    expect(ann.room(roomId).hasStandIn(BOB)).toBe(false);
    expect(digest(rob.room(roomId))).toBe(digest(ann.room(roomId)));
    // A rematch is a new game, from the recipe and not from the save.
    ann.say({ type: "table-rematch", roomId });
    expect(ann.room(roomId).game.state.turn.number).toBe(0);
    expect(digest(rob.room(roomId))).toBe(digest(ann.room(roomId)));
    // Neither was a whole game: a record of either would replay as another.
    expect(now.kept).toEqual([]);
  });

  it("can't have its seats changed while it waits, nor be made of rubbish", () => {
    const old = begun();
    const now = site();
    const ann = now.page(1, "a2");
    ann.host.loadGame(old.alice.host.saveGame(old.roomId, null)!, "a2");
    now.rest();
    const { roomId } = ann.last("room-created")!;
    ann.say({ type: "join-room", roomId, hostToken: "a2" });
    const refused = (m: ClientMessage): void => {
      const before = ann.errors().length;
      ann.say(m);
      expect(ann.errors().length).toBe(before + 1);
    };
    refused({ type: "add-seat", roomId });
    refused({ type: "add-bot", roomId, seat: BOB });
    refused({ type: "remove-seat", roomId, seat: BOB });
    refused({ type: "take-seat", roomId, clientToken: "x" });
    refused({ type: "set-room-settings", roomId, settings: { startingLife: 1 } });
    refused({ type: "start-game", roomId });
    refused({ type: "create-room", saved: {} as never });
    refused({ type: "create-room", saved: { recipe: { seats: [] }, state: "" } as never });
  });
});
