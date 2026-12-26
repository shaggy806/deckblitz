/** A solo game saved by its player and opened again (`saved-game.ts`,
 * `LocalRoomHost.saveGame` / `loadGame`). */

import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { stateFromJson } from "engine";
import type { ClientMessage, ServerMessage } from "protocol";
import { ALICE } from "../decks.js";
import { LocalRoomHost } from "../local-host.js";
import { SAVE_FORMAT, readSavedGame } from "../saved-game.js";

function page() {
  const received: ServerMessage[] = [];
  const host = new LocalRoomHost((message) => received.push(structuredClone(message)), { pacing: "immediate" });
  const last = <T extends ServerMessage["type"]>(type: T) =>
    received.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type).at(-1);
  /** Opens `text` and sits down in it, as the page does. */
  const open = (text: string, token = "tab-2"): string => {
    host.loadGame(text, token);
    const { roomId, seat } = last("room-created")!;
    host.message({ type: "join-room", roomId });
    host.message({ type: "claim-seat", roomId, seat: seat!, clientToken: token });
    return roomId;
  };
  return { host, received, last, open };
}

/** A game against one bot, past the opening hands. */
function playing() {
  const p = page();
  p.host.message({ type: "create-room", players: 2, hostToken: "h" });
  const { roomId } = p.last("room-created")!;
  p.host.message({ type: "join-room", roomId, hostToken: "h" });
  p.host.message({ type: "claim-seat", roomId, seat: ALICE, clientToken: "tab-1", ready: true });
  p.host.message({ type: "add-bot", roomId, seat: "bob" as never });
  p.host.message({ type: "start-game", roomId });
  p.host.message({ type: "dispatch", roomId, action: { type: "mulligan", player: ALICE, keep: true } });
  return { ...p, roomId };
}

describe("a saved game", () => {
  it("opens in another tab as it stood, its seat this tab's", () => {
    const first = playing();
    const before = first.last("state")!;
    const text = first.host.saveGame(first.roomId, "abc")!;
    expect(text).not.toContain("tab-1");
    const summary = readSavedGame(text);
    expect(summary).toMatchObject({ format: SAVE_FORMAT, build: "abc", turn: before.view.turn.number });
    expect(summary.players.map((p) => p.bot)).toEqual(
      before.view.turnOrder.map((player) => player !== ALICE),
    );

    const second = page();
    const roomId = second.open(text);
    expect(second.received.filter((m) => m.type === "error")).toEqual([]);
    const after = second.last("state")!;
    expect(roomId).not.toBe(first.roomId);
    expect(after.seat).toBe(ALICE);
    expect(after.view.turn).toEqual(before.view.turn);
    const hand = (view: typeof after.view) => Object.values(view.objects).filter((o) => o.zone === "hand" && o.owner === ALICE).map((o) => o.cardName);
    expect(hand(after.view).length).toBeGreaterThan(0);
    expect(hand(after.view)).toEqual(hand(before.view));
    expect(after.actions.length).toBeGreaterThan(0);
    // And it can be played: the bot has its seat.
    second.host.message({ type: "concede", roomId });
    expect(second.last("state")!.view.result.over).toBe(true);
  });

  it("goes by one id however often it is saved, opened or reloaded, and a rematch by another", () => {
    const first = playing();
    const id = readSavedGame(first.host.saveGame(first.roomId, null)!).id;
    expect(readSavedGame(first.host.saveGame(first.roomId, null)!).id).toBe(id);
    const second = page();
    const roomId = second.open(first.host.saveGame(first.roomId, null)!);
    expect(readSavedGame(second.host.saveGame(roomId, null)!).id).toBe(id);
    const reloaded = page();
    reloaded.host.restore(structuredClone(second.host.save()));
    reloaded.host.message({ type: "join-room", roomId });
    reloaded.host.message({ type: "claim-seat", roomId, seat: ALICE, clientToken: "tab-2" });
    expect(readSavedGame(reloaded.host.saveGame(roomId, null)!).id).toBe(id);

    first.host.message({ type: "concede", roomId: first.roomId });
    first.host.message({ type: "rematch", roomId: first.roomId });
    expect(readSavedGame(first.host.saveGame(first.roomId, null)!).id).not.toBe(id);
  });

  it("opens twice in one tab, as two rooms", () => {
    const first = playing();
    const save = first.host.saveGame(first.roomId, null)!;
    const a = first.open(save, "a");
    const b = first.open(save, "b");
    expect(new Set([a, b, first.roomId]).size).toBe(3);
    expect(first.received.filter((m) => m.type === "error")).toEqual([]);
  });

  it("isn't made of a game that is over, or of one not here", () => {
    const first = playing();
    expect(first.host.saveGame("NOPE2", null)).toBeNull();
    first.host.message({ type: "concede", roomId: first.roomId });
    expect(first.host.saveGame(first.roomId, null)).toBeNull();
  });

  it("says why one can't be opened, and leaves no room behind", () => {
    const first = playing();
    const save = first.host.saveGame(first.roomId, null)!;
    const file = JSON.parse(save) as { format: number; room: { state: { objects: Record<string, { cardName: string }>; players?: unknown } } };
    const { host, last } = page();
    const rooms = () => [...host.service.manager.all()].length;
    expect(() => host.loadGame("not json", "t")).toThrow("isn't a saved game");
    expect(() => host.loadGame('{"a":1}', "t")).toThrow("isn't a saved game");
    expect(() => host.loadGame(JSON.stringify({ ...file, format: SAVE_FORMAT + 1 }), "t")).toThrow("newer version");
    expect(() => host.loadGame(JSON.stringify({ ...file, room: {} }), "t")).toThrow("damaged");
    const unknown = structuredClone(file);
    Object.values(unknown.room.state.objects)[0].cardName = "No Such Card";
    expect(() => host.loadGame(JSON.stringify(unknown), "t")).toThrow("No Such Card");
    const broken = structuredClone(file);
    delete broken.room.state.players;
    expect(() => host.loadGame(JSON.stringify(broken), "t")).toThrow("older version");
    expect(rooms()).toBe(0);
    expect(last("room-created")).toBeUndefined();
  });

  // Saves written by earlier builds, one or more a format: a change that
  // stops one of these opening strands players' own. Add a migration to
  // `readSavedGame` instead of replacing the file.
  const saves = new URL("fixtures/saves/", import.meta.url);
  const withFriend = "format-1-with-a-friend.save.gz";
  it.each(readdirSync(saves).filter((name) => name !== withFriend))("still opens %s and plays on", (name) => {
    const text = gunzipSync(readFileSync(new URL(name, saves))).toString("utf8");
    const { open, host, last, received } = page();
    const roomId = open(text);
    expect(received.filter((m) => m.type === "error")).toEqual([]);
    expect(last("state")!.view.turn.number).toBe(readSavedGame(text).turn);
    // A dozen passes, the bots' moves between them.
    for (let i = 0; i < 12 && !last("state")!.view.result.over; i += 1) {
      if (!last("state")!.actions.some((a) => a.kind === "pass-priority")) break;
      host.message({ type: "dispatch", roomId, action: { type: "pass-priority", player: ALICE } });
    }
    expect(received.filter((m) => m.type === "error")).toEqual([]);
  });

  it("still opens one with a friend in it, as a waiting room of the server's", () => {
    const text = gunzipSync(readFileSync(new URL(withFriend, saves))).toString("utf8");
    const asked: ClientMessage[] = [];
    const host = new LocalRoomHost(() => {}, { pacing: "immediate", toServer: (m) => asked.push(m) });
    host.loadGame(text, "t");
    expect([...host.service.manager.all()]).toEqual([]);
    expect(asked).toEqual([expect.objectContaining({ type: "create-room", hostToken: "t" })]);
    const { saved } = asked[0] as Extract<ClientMessage, { type: "create-room" }>;
    expect(saved?.seat).toBe(ALICE);
    expect(saved?.recipe.seats.filter((s) => !s.bot).map((s) => s.name)).toEqual([null, "Rob"]);
    expect(stateFromJson(saved!.state).turn.number).toBe(readSavedGame(text).turn);
  });
});
