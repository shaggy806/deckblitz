import { describe, expect, it } from "vitest";

import { isSettled } from "../auto-settle.js";
import { AutomaticController } from "../controller.js";
import { Game } from "../game.js";
import { asPlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import { jsonKeepingBlanks, parseKeepingBlanks, stateFromJson, stateToJson } from "../state-wire.js";

const ALICE = asPlayerId("alice");
const BOB = asPlayerId("bob");

describe("a state sent as text", () => {
  it("comes back with a blank array slot still blank, where plain JSON makes it null", () => {
    // The shape of a spell with a declined "up to one" target: a blank slot
    // beside a chosen one.
    const targets = [{ kind: "object", id: "obj-1" }, undefined, { kind: "player", id: "bob" }];
    const state = { objects: { "obj-9": { targets, nested: [[undefined], []] } }, note: null } as unknown as GameState;

    const plain = JSON.parse(JSON.stringify(state)) as { objects: Record<string, { targets: unknown[] }> };
    expect(plain.objects["obj-9"].targets[1]).toBeNull();

    const back = stateFromJson(stateToJson(state)) as unknown as {
      objects: Record<string, { targets: unknown[]; nested: unknown[][] }>;
      note: null;
    };
    const slots = back.objects["obj-9"].targets;
    expect(slots).toHaveLength(3);
    expect(slots[1]).toBeUndefined();
    // A real element, not a hole: `every` and `map` see it.
    expect(1 in slots).toBe(true);
    expect(slots.map((slot) => slot === undefined)).toEqual([false, true, false]);
    expect(slots[0]).toEqual({ kind: "object", id: "obj-1" });
    expect(back.objects["obj-9"].nested).toEqual([[undefined], []]);
    expect(0 in back.objects["obj-9"].nested[0]).toBe(true);
    // A null that was a null stays one.
    expect(back.note).toBeNull();
  });

  // 2026-12-11: what still wrote plain JSON (a bot capture, a bug report, a
  // saved position) lost a blank slot the same way.
  it("keeps a blank slot blank inside anything that holds a state, a capture's shape", () => {
    const capture = { player: "alice", state: { objects: { "obj-9": { targets: [undefined, { kind: "player", id: "bob" }] } } } };
    const back = parseKeepingBlanks(jsonKeepingBlanks(capture, 2)) as typeof capture;
    expect(back.player).toBe("alice");
    expect(back.state.objects["obj-9"].targets).toEqual([undefined, { kind: "player", id: "bob" }]);
    expect(0 in back.state.objects["obj-9"].targets).toBe(true);
    // Text plain JSON wrote reads as it did.
    expect(parseKeepingBlanks(JSON.stringify(capture))).toEqual(JSON.parse(JSON.stringify(capture)));
  });

  it("carries a real game's state whole, and a game restored from it plays on the same", () => {
    const decks = [ALICE, BOB].map((player) => ({ player, cards: Array(40).fill("Forest") as string[] }));
    const game = Game.create({ seed: 5, decks });
    // Sixty actions, played as a room plays them: on to the next decision
    // each time, whoever it waits on passing or answering as little as they
    // may (a discard at cleanup), so the game really moves on a few turns.
    const keep = (g: Game): void => {
      for (let i = 0; i < 60; i += 1) {
        g.advanceUntil(isSettled);
        const asked = g.state.awaiting !== null ? g.state.awaiting.player : g.state.priority.holder;
        if (g.state.result.over || asked === null) throw new Error("nobody to ask");
        g.dispatch(new AutomaticController(asked).act(g.controllerView(asked)));
      }
      g.advanceUntil(isSettled);
    };
    keep(game);
    expect(game.state.turn.number).toBeGreaterThan(1);
    const text = stateToJson(game.snapshot());
    expect(stateFromJson(text)).toEqual(game.snapshot());
    // The same text again from what was read: nothing lost on the way.
    expect(stateToJson(stateFromJson(text))).toBe(text);

    const copy = Game.fromSnapshot(stateFromJson(text));
    keep(game);
    keep(copy);
    expect(copy.snapshot()).toEqual(game.snapshot());
  });
});
