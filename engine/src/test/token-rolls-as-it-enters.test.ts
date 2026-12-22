/**
 * A created token that rolls dice as it enters (rules 614.1c, 706): "an Elvish Impersonators
 * token", whose "as this creature enters, roll a six-sided die twice" sets its base power and
 * toughness (`basePtFromRolls`). Each token makes its own rolls, before it enters, each asked of
 * any shift (706.2a) as a card's are, and tokens one instruction makes for several players roll
 * before any of them is there. Rolls come from the seeded stream, so each test reads them off the
 * `dice-rolled` events.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

import { A, B, C, named, pt, settle, spawn, table, tokensNamed } from "./harness.js";

const TOKEN = "Elvish Impersonators Token";
const rolls = (game: Game) => game.state.eventLog.flatMap((e) => (e.type === "dice-rolled" ? [e] : []));
const create = (count: number): EffectSpec => ({ kind: "create-token", token: TOKEN, count });

/** Each roll's one result, two by two: a token's power and toughness. */
const pairs = (game: Game, from = 0) => {
  const results = rolls(game).slice(from).map((r) => r.results[0] + (r.shifts?.[0] ?? 0));
  return Array.from({ length: results.length / 2 }, (_, i) => ({ power: results[2 * i], toughness: results[2 * i + 1] }));
};

describe("a token that rolls as it enters", () => {
  it("sets its base power and toughness from its own two rolls", () => {
    const { game } = table({ seed: 2 });
    game.debugApplyEffect(A, create(1));
    settle(game);
    expect(rolls(game).map((r) => [r.player, r.sides, r.results.length])).toEqual([[A, 6, 1], [A, 6, 1]]);
    expect(named(game, TOKEN, A).map((id) => pt(game, id))).toEqual(pairs(game));
  });

  it("rolls for each of several tokens apart, never as a stack that rolled once", () => {
    const { game } = table({ seed: 2 });
    game.debugApplyEffect(A, create(9));
    settle(game);
    expect(rolls(game)).toHaveLength(18);
    const made = named(game, TOKEN, A);
    expect(made).toHaveLength(9);
    expect(made.map((id) => pt(game, id))).toEqual(pairs(game));
    expect(new Set(made.map((id) => JSON.stringify(pt(game, id)))).size).toBeGreaterThan(1);
    // And later ones aren't folded into those.
    game.debugApplyEffect(A, create(1));
    settle(game);
    expect(rolls(game)).toHaveLength(20);
    expect(tokensNamed(game, TOKEN, A)).toBe(10);
  });

  it("rolls again for the token a doubler adds", () => {
    const { game } = table({ seed: 4 });
    spawn(game, "Anointed Procession");
    game.debugApplyEffect(A, create(1));
    settle(game);
    expect(rolls(game)).toHaveLength(4);
    expect(named(game, TOKEN, A).map((id) => pt(game, id))).toEqual(pairs(game));
  });

  it("asks for a shift of the roll before it enters (Vedalken Squirrel-Whacker's exchange)", () => {
    for (let seed = 1; seed < 200; seed += 1) {
      const { game, a } = table({ seed });
      const whacker = spawn(game, "Vedalken Squirrel-Whacker");
      game.debugApplyEffect(A, { kind: "become", target: 0, power: 1, toughness: 1, duration: "permanent" }, [
        { kind: "object", object: whacker },
      ]);
      const from = rolls(game).length;
      const offers: (readonly string[])[] = [];
      const there: number[] = [];
      // The first roll exchanged with its base power, anything after declined.
      a.chooseModesFn = (_view, _min, _max, texts) => {
        offers.push(texts);
        there.push(tokensNamed(game, TOKEN));
        return offers.length === 1 ? [texts.findIndex((text) => text.endsWith("base power, 1"))] : [];
      };
      game.debugApplyEffect(A, create(1));
      settle(game);
      const [first] = rolls(game).slice(from);
      if (offers.length === 0 || first.shifts === undefined) continue; // a 1: nothing to exchange
      expect(there.every((n) => n === 0)).toBe(true);
      const [token] = named(game, TOKEN, A);
      expect(pt(game, token)).toEqual(pairs(game, from)[0]);
      expect(pt(game, token).power).toBe(1);
      expect(pt(game, whacker)).toEqual({ power: first.results[0], toughness: 1 });
      return;
    }
    throw new Error("no seed offered an exchange");
  });

  it("has every player's rolled before any of them enters, in turn order", () => {
    const { game } = table({ players: 3, seed: 6 });
    game.debugApplyEffect(A, {
      kind: "for-each-player",
      who: "each-player",
      simultaneous: true,
      effect: { ...create(1), who: "that-player" } as EffectSpec,
    });
    settle(game);
    const order = game.state.eventLog.flatMap((e) =>
      e.type === "dice-rolled" ? [`roll ${e.player}`] : e.type === "permanent-entered-battlefield" ? ["enter"] : [],
    );
    expect(order).toEqual(["alice", "alice", "bob", "bob", "carol", "carol"].map((p) => `roll ${p}`).concat(["enter", "enter", "enter"]));
    const token = (player: typeof A): ObjectId => named(game, TOKEN, player)[0];
    expect([A, B, C].map((p) => pt(game, token(p)))).toEqual(pairs(game));
  });
});
