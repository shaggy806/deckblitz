/**
 * What a read of the whole code found on 2026-12-23 about triggers: how a token
 * stack hears its own tokens, a thousand tokens that each hear the others
 * enter, and what it costs to make and to order a trigger.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, ref, settle, spawn, table, tokensNamed } from "./harness.js";

/** `player` creates `n` tokens that are copies of `model`, all at once: what
 * triggers goes on the stack, and nothing resolves. */
function copies(game: Game, model: ObjectId, n: number, player: PlayerId = A): void {
  const spec: EffectSpec = { kind: "create-token-copy", of: 0, count: n, who: "you" };
  game.debugApplyEffect(player, spec, [ref(model)]);
  game.advanceUntil((s) => s.awaiting !== null || (s.priority.holder !== null && s.pendingTriggers.length === 0));
}

describe("a token hears itself enter once, and the others it entered with", () => {
  it("ten that make a Soldier as they enter make ten (Attended Knight)", () => {
    const { game } = table();
    copies(game, spawn(game, "Attended Knight"), 10);
    settle(game);
    expect(tokensNamed(game, "Soldier Token")).toBe(10);
  });

  it("one more beside its twin makes one more (Attended Knight, copied three times in a turn)", () => {
    const { game } = table();
    const knight = spawn(game, "Attended Knight");
    for (const made of [1, 2, 3]) {
      copies(game, knight, 1);
      settle(game);
      expect(tokensNamed(game, "Soldier Token")).toBe(made);
    }
  });

  it("\"another\" is the rest of them to each, once a turn each (Mechan Assembler)", () => {
    const { game } = table();
    const assembler = spawn(game, "Mechan Assembler");
    copies(game, assembler, 1);
    settle(game);
    // The card hears the token, and the token the Robot made for that.
    expect(tokensNamed(game, "Robot Token")).toBe(2);
    copies(game, assembler, 9);
    settle(game);
    // Those two have had theirs, and the nine each hear the other eight.
    expect(tokensNamed(game, "Robot Token")).toBe(11);
  });

  it("\"this or another\" is each of them for each (Ganax, Astral Hunter, not legendary)", () => {
    const { game } = table({ ownRegistry: true });
    game.registry.register({ ...game.registry.get("Ganax, Astral Hunter"), name: "Common Ganax", supertypes: [] });
    copies(game, spawn(game, "Common Ganax"), 9);
    settle(game);
    // Nine tokens and the card each see nine Dragons enter.
    expect(tokensNamed(game, "Treasure Token")).toBe(90);
  });
});

it("a thousand triggers waiting at once are no loop (thirty-three Soul Wardens)", () => {
  const { game } = table();
  copies(game, spawn(game, "Soul Warden"), 33);
  // Each token hears the other thirty-two, and the card all of them.
  expect(game.state.zones.shared.stack).toHaveLength(33 * 33);
  const before = game.state.players[A].life;
  settle(game);
  expect(game.state.result).toMatchObject({ over: false });
  expect(game.state.players[A].life - before).toBe(33 * 33);
});
