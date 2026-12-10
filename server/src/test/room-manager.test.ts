import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ABANDONED_LOBBY_MS, RoomManager } from "../room-manager.js";
import { ALICE } from "../decks.js";

function config(seed = 1) {
  return { seed };
}

describe("RoomManager", () => {
  it("creates a pending room with a short, unique code", () => {
    const manager = new RoomManager();
    const room = manager.createPending(2, config());
    expect(room.id).toMatch(/^[A-Z0-9]{5}$/);
    expect(manager.get(room.id)).toBe(room);
  });

  it("never collides two rooms' codes", () => {
    const manager = new RoomManager();
    const ids = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      ids.add(manager.createPending(2, config(i)).id);
    }
    expect(ids.size).toBe(50);
  });

  it("takes a code its caller allocated, and refuses one in use", () => {
    const manager = new RoomManager();
    const room = manager.createPending(2, config(), undefined, "ABCDE");
    expect(room.id).toBe("ABCDE");
    expect(manager.get("ABCDE")).toBe(room);
    expect(() => manager.createPending(2, config(), undefined, "ABCDE")).toThrow(/already in use/);
    expect(() => manager.createTutorial("learn-commander", undefined, "ABCDE")).toThrow(/already in use/);
    expect(manager.get("ABCDE")).toBe(room);
    expect(manager.createTutorial("learn-commander", undefined, "TUTOR").id).toBe("TUTOR");
    expect(manager.createBuilder("dev", "BUILD").id).toBe("BUILD");
    expect(manager.kindOf("ABCDE")).toBe("lobby");
    expect(manager.kindOf("TUTOR")).toBe("tutorial");
    expect(manager.kindOf("BUILD")).toBe("builder");
  });

  it("says when a room is added or removed, and what made it", () => {
    const manager = new RoomManager();
    const seen: string[] = [];
    manager.onRoomAdded = (id, kind) => seen.push(`+${id}:${kind}`);
    manager.onRoomRemoved = (id, kind) => seen.push(`-${id}:${kind}`);
    manager.createPending(2, config(), undefined, "LOBBY");
    // An unknown lesson is refused before any code is taken.
    expect(() => manager.createTutorial("no-such-lesson", undefined, "NOPE2")).toThrow();
    expect(manager.remove("LOBBY")).toBe(true);
    expect(manager.remove("LOBBY")).toBe(false);
    expect(seen).toEqual(["+LOBBY:lobby", "-LOBBY:lobby"]);
    expect(manager.kindOf("LOBBY")).toBeUndefined();
    // The code is free again.
    expect(manager.createPending(2, config(), undefined, "LOBBY").id).toBe("LOBBY");
  });

  it("returns undefined for an unknown room id", () => {
    const manager = new RoomManager();
    expect(manager.get("NOPE1")).toBeUndefined();
  });

  describe("promote", () => {
    it("refuses to promote a room that isn't ready yet", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      room.claimSeat(ALICE, "alice-token", { send: () => {} });
      expect(() => manager.promote(room.id)).toThrow(/isn't ready/);
    });

    it("builds a real Game once every seat is claimed or bot-filled, replaying connections", () => {
      const manager = new RoomManager();
      const pending = manager.createPending(2, config());
      const aliceConnection = { send: () => {} };
      pending.claimSeat(ALICE, "alice-token", aliceConnection, "Alice");
      pending.addBot(pending.seatStatuses()[1].player);
      expect(pending.isReady()).toBe(true);

      const room = manager.promote(pending.id);
      expect(manager.get(pending.id)).toBe(room);
      expect(room.seatOf(aliceConnection)).toBe(ALICE);
      expect(room.seatStatuses().find((s) => s.player === ALICE)?.displayName).toBe("Alice");
      expect(room.seatStatuses().every((s) => s.claimed || s.isBot)).toBe(true);
    });

    it("keeps the seat of a player who readied up and then dropped, a stand-in playing it until they're back", () => {
      const manager = new RoomManager({ pacing: "immediate" });
      const pending = manager.createPending(2, config());
      const bobSeat = pending.seatStatuses()[1].player;
      pending.claimSeat(ALICE, "alice-token", { send: () => {} }, "Alice", undefined, true);
      const bobConnection = { send: () => {} };
      pending.claimSeat(bobSeat, "bob-token", bobConnection, "Bob", undefined, true);
      // Bob's lid closes. He had readied, so the waiting room holds his seat
      // and the host can still start.
      pending.disconnect(bobConnection);
      expect(pending.allReady()).toBe(true);

      const room = manager.promote(pending.id);
      // His seat is still his in the game, a stand-in bot playing it: left
      // unclaimed (before 2026-12-10) the game waited on his opening hand and
      // the first stranger with the link could sit in it, with his deck.
      expect(room.seatStatuses().find((s) => s.player === bobSeat)).toMatchObject({
        claimed: true,
        online: false,
        isBot: true,
        displayName: "Bob",
      });
      expect(room.hasStandIn(bobSeat)).toBe(true);
      expect(() => room.claimSeat(bobSeat, "a-stranger", { send: () => {} })).toThrow(/played by a bot|already claimed/);

      // His own token takes it back, and the stand-in goes.
      const back = { send: () => {} };
      room.claimSeat(bobSeat, "bob-token", back);
      expect(room.seatOf(back)).toBe(bobSeat);
      expect(room.hasStandIn(bobSeat)).toBe(false);
      expect(room.seatStatuses().find((s) => s.player === bobSeat)).toMatchObject({ online: true, isBot: false });
    });
  });

  describe("reapIdle", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("deletes a room with no connected seats once it's past the idle threshold", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      vi.advanceTimersByTime(1_000);

      expect(manager.reapIdle(500)).toBe(1);
      expect(manager.get(room.id)).toBeUndefined();
    });

    it("leaves a room alone until it's actually past the threshold", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      vi.advanceTimersByTime(1_000);

      expect(manager.reapIdle(5_000)).toBe(0);
      expect(manager.get(room.id)).toBe(room);
    });

    it("never reaps a room with a connected seat, no matter how idle", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      room.claimSeat(ALICE, "alice-token", { send: () => {} });
      vi.advanceTimersByTime(1_000_000);

      expect(manager.reapIdle(500)).toBe(0);
      expect(manager.get(room.id)).toBe(room);
    });

    it("resets the idle clock on real activity (a claim)", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      const connection = { send: () => {} };
      vi.advanceTimersByTime(1_000);
      room.claimSeat(ALICE, "alice-token", connection);
      room.disconnect(connection); // back to zero connected seats
      vi.advanceTimersByTime(1_000);

      // 1000ms since the claim, not 2000ms since creation.
      expect(manager.reapIdle(1_500)).toBe(0);
      expect(manager.get(room.id)).toBe(room);
    });

    // 2026-12-08: six lobbies opened and left filled the live shard's cap
    // (each weighs a full table of bots), refusing every create for 30 min.
    it("reaps an empty lobby after its short grace, long before the idle threshold", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      vi.advanceTimersByTime(ABANDONED_LOBBY_MS - 1_000);
      expect(manager.reapIdle(30 * 60_000)).toBe(0);

      vi.advanceTimersByTime(2_000);
      expect(manager.reapIdle(30 * 60_000)).toBe(1);
      expect(manager.get(room.id)).toBeUndefined();
    });

    it("counts a lobby's grace from the last person leaving", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config());
      const connection = { send: () => {} };
      room.claimSeat(ALICE, "alice-token", connection);
      vi.advanceTimersByTime(ABANDONED_LOBBY_MS * 2);
      room.disconnect(connection);
      vi.advanceTimersByTime(1_000);

      expect(manager.reapIdle(30 * 60_000)).toBe(0);
    });

    it("never reaps a lobby whose host is there without a seat", () => {
      const manager = new RoomManager();
      const room = manager.createPending(2, config(), "host-token");
      room.bindHost({ send: () => {} }, "host-token");
      vi.advanceTimersByTime(1_000_000);

      expect(room.unseatedHost()).not.toBeNull();
      expect(manager.reapIdle(500)).toBe(0);
    });
  });
});
