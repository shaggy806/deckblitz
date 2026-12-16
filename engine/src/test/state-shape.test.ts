import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { stateDigest } from "../state-digest.js";
import { copyOfState, gameObjectOf, gameStateOf, playerStateOf, unset } from "../state-shape.js";
import { cloneGameState } from "../state.js";
import type { GameObject, GameState, PlayerState } from "../state.js";
import { A, B, attack, cast, lands, ref, spawn, table, toHand } from "./harness.js";

// The records of a game's state have one fixed form each (`state-shape.ts`):
// built any other way, or with a field deleted, one becomes a hash table and
// every read of it is slow. Nothing about a game changes when that happens,
// so nothing but a test says so.

const forms = {
  object: Object.keys(gameObjectOf({} as GameObject)),
  player: Object.keys(playerStateOf({} as PlayerState)),
  state: Object.keys(gameStateOf({ turn: {} } as GameState)),
  turn: Object.keys(gameStateOf({ turn: {} } as GameState).turn),
};

describe("the fixed forms of the state's records", () => {
  it("each has fewer than 128 fields, past which an object literal is a hash table", () => {
    for (const fields of Object.values(forms)) {
      expect(fields.length).toBeGreaterThan(20);
      expect(fields.length).toBeLessThan(128);
    }
  });

  // `delete object.controlEndsAtCleanup` is `unset(object, "controlEndsAtCleanup")`.
  // A name in a map (`delete state.objects[id]`) is another thing, and stays.
  it("no engine code deletes one of their fields", () => {
    const src = fileURLToPath(new URL("..", import.meta.url));
    const files = readdirSync(src, { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts") && !/^(test|cards\/(pool|tokens|scaffold))\//.test(file));
    expect(files.length).toBeGreaterThan(100);
    const fields = new Set(Object.values(forms).flat());
    const deleted = files.flatMap((file) =>
      [...readFileSync(path.join(src, file), "utf8").matchAll(/\bdelete [\w.()[\]!?"' ]*?\.(\w+);/g)]
        .filter((found) => fields.has(found[1]!))
        .map((found) => `${file}: ${found[0]}`),
    );
    expect(deleted).toEqual([]);
  });

  it("a copy's records have the form of those they copy, after a turn of play", () => {
    const { game, a } = table();
    lands(game, "Mountain", 3);
    const bear = spawn(game, "Grizzly Bears");
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    attack(game, a, [bear]);
    const copy = cloneGameState(game.state);
    for (const id of Object.keys(copy.objects) as (keyof typeof copy.objects)[]) {
      expect(Object.keys(copy.objects[id]).slice(0, forms.object.length)).toEqual(forms.object);
    }
    expect(Object.keys(copy.players[A]).slice(0, forms.player.length)).toEqual(forms.player);
    expect(Object.keys(copy.turn).slice(0, forms.turn.length)).toEqual(forms.turn);
    expect(Object.keys(copy).slice(0, forms.state.length)).toEqual(forms.state);
    expect(copy).toEqual(game.state);
  });

  it("a field cleared reads as one never set", () => {
    const { game } = table();
    const bear = spawn(game, "Grizzly Bears");
    const before = stateDigest(game.state);
    game.state.objects[bear].hastyUntilItLeaves = true;
    expect(stateDigest(game.state)).not.toBe(before);
    unset(game.state.objects[bear], "hastyUntilItLeaves");
    expect(stateDigest(game.state)).toBe(before);
    // The same fields, if not in the same order, and the same read as text.
    const copy = copyOfState(game.state);
    expect(stateDigest(copy, { events: true })).toBe(stateDigest(game.state, { events: true }));
    expect(JSON.parse(JSON.stringify(copy))).toEqual(JSON.parse(JSON.stringify(game.state)));
  });
});
