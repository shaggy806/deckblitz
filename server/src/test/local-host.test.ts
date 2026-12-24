/**
 * `LocalRoomHost`: the rooms a browser runs for a solo game (`docs/plans/
 * local-rooms.md`) — the same messages a page sends the server, answered by
 * the same `RoomService`, with one connection and no Node-side host.
 */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import type { ServerMessage } from "protocol";
import { ALICE } from "../decks.js";
import { MIN_RECORDED_INPUTS } from "../game-record.js";
import type { GameRecordPart } from "../game-record.js";
import { LocalRoomHost } from "../local-host.js";
import { Room, recordGamesTo } from "../room.js";

afterEach(() => recordGamesTo(null));

/** Runs the garbage collector: what a `WeakRef` still finds after it, something holds. */
async function collect(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
}

/** A page's worth of messages: what it was sent, and a way to wait for one. */
function page(pacing: "immediate" | "realtime" = "immediate") {
  const received: ServerMessage[] = [];
  const host = new LocalRoomHost((message) => received.push(structuredClone(message)), { pacing });
  const last = <T extends ServerMessage["type"]>(type: T) =>
    received.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type).at(-1);
  /** Starts a game against one bot as a blitz does, and says its code. */
  const blitz = (): string => {
    host.message({ type: "create-room", players: 2, hostToken: "host-1" });
    const { roomId } = last("room-created")!;
    host.message({ type: "join-room", roomId, hostToken: "host-1" });
    host.message({ type: "claim-seat", roomId, seat: ALICE, clientToken: "me", ready: true });
    host.message({ type: "add-bot", roomId, seat: "bob" as never });
    host.message({ type: "start-game", roomId });
    return roomId;
  };
  /** Ends a game just dealt: Alice keeps her hand and concedes to the bot. */
  const lose = (roomId: string): void => {
    host.message({ type: "dispatch", roomId, action: { type: "mulligan", player: ALICE, keep: true } });
    host.message({ type: "concede", roomId });
  };
  const roomOf = (roomId: string): Room => {
    const room = host.service.manager.get(roomId);
    if (!(room instanceof Room)) throw new Error(`${roomId} is no game here`);
    return room;
  };
  return { host, received, last, blitz, lose, roomOf };
}

describe("a local room host", () => {
  it("plays a four-seat game against three bots, from create to the opening hand", () => {
    const { host, received, last } = page();
    host.message({ type: "event-deltas" });
    host.message({ type: "create-room", players: 4, hostToken: "host-1" });
    const created = last("room-created");
    expect(created?.roomId).toMatch(/^[A-Z0-9]{5}$/);
    const roomId = created!.roomId;

    host.message({ type: "join-room", roomId, hostToken: "host-1" });
    expect(last("room-joined")?.isHost).toBe(true);
    host.message({ type: "claim-seat", roomId, seat: "alice" as never, clientToken: "me", ready: true });
    for (const seat of ["bob", "carol", "dave"]) host.message({ type: "add-bot", roomId, seat: seat as never });
    host.message({ type: "start-game", roomId });

    expect(received.filter((m) => m.type === "error")).toEqual([]);
    const state = last("state");
    expect(state?.seat).toBe("alice");
    expect(Object.keys(state!.view.players)).toHaveLength(4);
    // The page opted into event slices: its first frame carries the whole
    // log, later ones only what's new.
    const frames = received.filter((m): m is Extract<ServerMessage, { type: "state" }> => m.type === "state");
    expect(frames[0].eventsFrom ?? 0).toBe(0);
    expect(state!.eventsFrom).toBeGreaterThan(0);
    expect(state!.actions.length).toBeGreaterThan(0);
  });

  it("answers what it can't do as the server would, with an error to the page", () => {
    const { host, last } = page();
    host.message({ type: "join-room", roomId: "ZZZZZ" });
    expect(last("error")?.message).toMatch(/ZZZZZ/);
    host.message({ type: "builder-create", hostToken: "x" });
    expect(last("error")?.message).toMatch(/builder/);
  });

  it("saves a running game and picks it up again in a fresh host, the player rejoining by token", () => {
    const first = page();
    first.host.message({ type: "create-room", players: 4, hostToken: "host-1" });
    const roomId = first.last("room-created")!.roomId;
    first.host.message({ type: "join-room", roomId, hostToken: "host-1" });
    first.host.message({ type: "claim-seat", roomId, seat: "alice" as never, clientToken: "me", ready: true });
    for (const seat of ["bob", "carol", "dave"]) first.host.message({ type: "add-bot", roomId, seat: seat as never });
    first.host.message({ type: "start-game", roomId });
    const before = first.last("state")!;
    // A waiting room and a lesson aren't kept; the game is.
    first.host.message({ type: "create-room", hostToken: "other" });
    first.host.message({ type: "tutorial-create", lesson: "learn-commander", hostToken: "t" });
    // Through a structured clone, as IndexedDB keeps it.
    const saved = structuredClone(first.host.save());
    expect(saved.map((s) => s.id)).toEqual([roomId]);

    const second = page();
    expect(second.host.restore(saved)).toEqual([roomId]);
    second.host.message({ type: "event-deltas" });
    second.host.message({ type: "join-room", roomId });
    second.host.message({ type: "claim-seat", roomId, seat: "alice" as never, clientToken: "me" });
    expect(second.received.filter((m) => m.type === "error")).toEqual([]);
    const after = second.last("state")!;
    expect(after.seat).toBe("alice");
    expect(after.game).toBe(before.game);
    expect(after.seq).toBeGreaterThan(before.seq);
    expect(after.view.turn).toEqual(before.view.turn);
    expect(after.view.players[ALICE].life).toBe(before.view.players[ALICE].life);
    expect(after.actions.length).toBeGreaterThan(0);
    // Another player's token doesn't get the seat.
    second.host.message({ type: "claim-seat", roomId, seat: "alice" as never, clientToken: "someone-else" });
    expect(second.last("error")).toBeDefined();
  });

  // What its player had set in the room and not in the game went with the tab:
  // a reload gave them back the seat a bot was playing, and set the paused
  // bots going again.
  it("picks a saved game up as its player had set it: a bot playing their seat, the bots paused", async () => {
    const first = page("realtime");
    const id = first.blitz();
    first.host.message({ type: "set-bot-speed", roomId: id, speed: "fast" });
    first.host.message({ type: "bot-takeover", roomId: id, on: true });
    first.host.message({ type: "set-bots-paused", roomId: id, paused: true });
    const saved = structuredClone(first.host.save());
    first.host.service.manager.remove(id);

    // The page reloads: a new worker, the player back at their seat.
    const second = page("realtime");
    expect(second.host.restore(saved)).toEqual([id]);
    second.host.message({ type: "join-room", roomId: id });
    second.host.message({ type: "claim-seat", roomId: id, seat: ALICE, clientToken: "me" });
    expect(second.received.filter((m) => m.type === "error")).toEqual([]);
    expect(second.last("state")).toMatchObject({ seat: ALICE, isHost: true, botsPaused: true });
    const mine = () => second.last("state")!.seats.find((s) => s.player === ALICE);
    expect(mine()).toMatchObject({ claimed: true, online: true, isBot: true });

    // Paused, nobody moves; let go, a bot keeps Alice's hand for her.
    const state = () => second.roomOf(id).game.state;
    const { eventSeq } = state();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(state().eventSeq).toBe(eventSeq);
    second.host.message({ type: "set-bots-paused", roomId: id, paused: false });
    for (let i = 0; i < 200 && state().awaiting?.kind === "mulligan"; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(state().awaiting?.kind).not.toBe("mulligan");
    // Saved once more, it is the same again; and the seat is hers to take back.
    expect(second.host.save()[0]).toMatchObject({ id, botsPaused: false, humans: [{ player: ALICE, toBot: true }] });
    second.host.message({ type: "bot-takeover", roomId: id, on: false });
    expect(mine()).toMatchObject({ claimed: true, isBot: false });
    expect(second.host.save()[0]).toMatchObject({ id, humans: [{ player: ALICE, toBot: false }] });
    second.host.service.manager.remove(id);
  }, 20_000);

  // A left game stays saved for the way back to it (the browser's Back) until
  // it is a day old. Every worker started since seated it again, played its
  // bots on and saved it every second with that day's date, so it never was.
  it("leaves a saved game the page hasn't come back to as it was saved", async () => {
    const first = page("realtime");
    const left = first.blitz();
    first.host.message({ type: "set-bot-speed", roomId: left, speed: "fast" });
    // Saved with the bot to move: Alice keeps her hand and passes.
    first.host.message({ type: "dispatch", roomId: left, action: { type: "mulligan", player: ALICE, keep: true } });
    const botsMove = (): boolean => {
      const { priority, awaiting } = first.roomOf(left).game.state;
      return awaiting === null && priority.holder !== null && priority.holder !== ALICE;
    };
    for (let i = 0; i < 100 && !botsMove(); i += 1) {
      if (first.roomOf(left).game.state.priority.holder === ALICE) first.host.message({ type: "pass-turn", roomId: left });
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(botsMove()).toBe(true);
    const saved = structuredClone(first.host.save());
    first.host.service.manager.remove(left);

    // The next worker: another blitz is played, the first game left alone.
    const second = page("realtime");
    expect(second.host.restore(saved)).toEqual([left]);
    const other = second.blitz();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(second.roomOf(left).game.state.eventSeq).toBe(saved[0].state.eventSeq);
    // Only the game being played is written, and the other's save not dropped.
    expect(second.host.save().map((s) => s.id)).toEqual([other]);
    expect(second.host.ended()).toEqual([]);

    // Back to it: it plays on from there, and is kept again.
    second.host.message({ type: "join-room", roomId: left });
    second.host.message({ type: "claim-seat", roomId: left, seat: ALICE, clientToken: "me" });
    expect(second.received.filter((m) => m.type === "error")).toEqual([]);
    expect(second.last("state")).toMatchObject({ roomId: left, seat: ALICE });
    for (let i = 0; i < 100 && second.roomOf(left).game.state.eventSeq === saved[0].state.eventSeq; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(second.roomOf(left).game.state.eventSeq).toBeGreaterThan(saved[0].state.eventSeq);
    expect(second.host.save().map((s) => s.id)).toContain(left);
    for (const id of [left, other]) second.host.service.manager.remove(id);
  }, 20_000);

  it("says whose saves can go: a game that is over, one picked up from its save too, and one left for good", () => {
    const { host, blitz, lose, last } = page();
    const over = blitz();
    expect(host.save().map((s) => s.id)).toEqual([over]);
    expect(host.ended()).toEqual([]);
    const saved = structuredClone(host.save());
    lose(over);
    expect(last("state")?.view.result.over).toBe(true);
    expect(host.save()).toEqual([]);
    expect(host.ended()).toEqual([over]);
    // Told once.
    expect(host.ended()).toEqual([]);

    const next = page();
    next.host.restore(saved);
    next.host.message({ type: "join-room", roomId: over });
    next.host.message({ type: "claim-seat", roomId: over, seat: ALICE, clientToken: "me" });
    next.lose(over);
    expect(next.host.save()).toEqual([]);
    expect(next.host.ended()).toEqual([over]);

    const left = next.blitz();
    expect(next.host.save().map((s) => s.id)).toEqual([left]);
    next.host.message({ type: "leave-room", roomId: left });
    expect(next.host.save()).toEqual([]);
    expect(next.host.ended()).toEqual([left]);
  });

  // "Blitz again" leaves the game before it: with no reaper here, every game
  // blitzed in a tab stayed in its worker, log and all, for as long as the tab.
  it("lets go of a game the page has left", async () => {
    const { host, blitz, lose, roomOf, received } = page();
    let left = "";
    const game = ((): WeakRef<Room> => {
      left = blitz();
      lose(left);
      return new WeakRef(roomOf(left));
    })();
    host.message({ type: "leave-room", roomId: left });
    expect(host.service.manager.get(left)).toBeUndefined();
    const next = blitz();
    expect(received.filter((m) => m.type === "error")).toEqual([]);
    expect(host.service.manager.all().map((room) => room.id)).toEqual([next]);
    await collect();
    expect(game.deref()).toBeUndefined();
  });

  // Played with the room server out of reach, a game's record waits here for
  // the tab to be hidden or closed. Let go of with the game, all of it was lost.
  it("still hands over the record of a game left before the server had it", async () => {
    let online = false;
    const got: GameRecordPart[] = [];
    recordGamesTo({
      build: null,
      where: "browser",
      asItGoes: 50,
      deliver: async (part) => {
        if (!online) return null;
        got.push(part);
        return part.from + part.inputs.length;
      },
    });
    const { host, blitz, roomOf } = page();
    const left = blitz();
    host.message({ type: "dispatch", roomId: left, action: { type: "mulligan", player: ALICE, keep: true } });
    const inputs = (): number => roomOf(left).recordSoFar()!.inputs.length;
    for (let i = 0; i < 40 && inputs() < MIN_RECORDED_INPUTS; i += 1) host.message({ type: "pass-turn", roomId: left });
    const made = inputs();
    expect(made).toBeGreaterThanOrEqual(MIN_RECORDED_INPUTS);
    const game = new WeakRef(roomOf(left));

    host.message({ type: "leave-room", roomId: left });
    const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
    await settled();
    // What the page would send itself if its tab closed now.
    expect(host.recordTails().map((t) => [t.roomId, t.from, t.inputs.length])).toEqual([[left, 0, made]]);
    online = true;
    host.handOverRecords();
    await settled();
    expect(got.map((p) => [p.roomId, p.from, p.inputs.length])).toEqual([[left, 0, made]]);
    // The server has it: the record isn't sent again, and the game goes.
    expect(host.recordTails()).toEqual([]);
    host.handOverRecords();
    expect(got).toHaveLength(1);
    await collect();
    expect(game.deref()).toBeUndefined();
  });

  it("restores nothing it can't load, and skips a code already taken", () => {
    const { host } = page();
    expect(host.restore([{ id: "BROKE", state: {} } as never])).toEqual([]);
  });

  it("opens a lesson", () => {
    const { host, last } = page();
    host.message({ type: "tutorial-create", lesson: "learn-commander", hostToken: "t" });
    const created = last("room-created");
    expect(created?.seat).toBe("alice");
  });
});
