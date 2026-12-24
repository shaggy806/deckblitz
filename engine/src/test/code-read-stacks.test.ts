/**
 * Tokens kept as one object against the same tokens kept apart: what a review
 * of 2026-12-24 found by playing random boards both ways. Eight or more
 * identical tokens made at once share an object, seven don't, so most of these
 * ask the same of seven and of ten.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, lands, ref, settle, spawn, table, toHand, tokensNamed } from "./harness.js";

/** `player` creates `n` tokens that are copies of `model`, all at once: what
 * triggers goes on the stack, and nothing resolves. */
function copies(game: Game, model: ObjectId, n: number, player: PlayerId = A): void {
  now(game, { kind: "create-token-copy", of: 0, count: n, who: "you" }, model, player);
}

/** `effect` happens, with what it triggers put on the stack. */
function now(game: Game, effect: EffectSpec, target?: ObjectId, player: PlayerId = A): void {
  game.debugApplyEffect(player, effect, target === undefined ? [] : [ref(target)]);
  game.advanceUntil((s) => s.awaiting !== null || (s.priority.holder !== null && s.pendingTriggers.length === 0));
}

/** The +1/+1 counters on each token named `name`, one number a token. */
function countersOn(game: Game, name: string): number[] {
  return game.state.zones.shared.battlefield
    .map((id) => game.state.objects[id])
    .filter((o) => o.isToken && (o.copyOf ?? o.cardName) === name)
    .flatMap((o) => Array<number>(o.stackCount ?? 1).fill(o.counters["+1/+1"] ?? 0))
    .sort((a, b) => a - b);
}

describe.each([7, 10])("%i tokens that leave together each see the others go (rule 603.10a)", (n) => {
  it("dying: a Treasure to each for every other one (Pitiless Plunderer)", () => {
    const { game } = table();
    copies(game, spawn(game, "Pitiless Plunderer"), n);
    settle(game);
    now(game, { kind: "destroy-all", filter: { type: "creature" } });
    settle(game);
    // The card they copy is one of them.
    expect(tokensNamed(game, "Treasure Token")).toBe((n + 1) * n);
  });

  it("dying, itself or another: each for every one of them (Xathrid Necromancer)", () => {
    const { game } = table();
    copies(game, spawn(game, "Xathrid Necromancer"), n);
    settle(game);
    now(game, { kind: "destroy-all", filter: { type: "creature" } });
    settle(game);
    expect(tokensNamed(game, "Zombie Token")).toBe((n + 1) * (n + 1));
  });

  it("leaving: a Clue to each for every other one with a counter (Angelic Sleuth)", () => {
    const { game } = table();
    copies(game, spawn(game, "Angelic Sleuth"), n);
    settle(game);
    now(game, { kind: "add-counter-all", filter: { token: true }, counter: "+1/+1", amount: 1 });
    now(game, { kind: "return-to-hand-all", filter: { token: true } });
    settle(game);
    // The card stays, and sees them all.
    expect(tokensNamed(game, "Clue Token")).toBe(n * n);
  });
});
