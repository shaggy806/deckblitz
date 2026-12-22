/**
 * Dice rolled as a permanent enters (rules 614.1c, 706): the
 * enters-battlefield replacement's `rollAsEnters` and its counters'
 * `"rolled-as-enters"` — Neverwinter Hydra's "As this creature enters, roll X
 * d6. It enters with a number of +1/+1 counters on it equal to the total of
 * those results." The rolls come from the seeded stream, so each test reads
 * the `dice-rolled` event. Also: what a permanent does as it enters happens
 * once when it's cast (Thief of Blood), not at the look before it moves, and
 * so for a token copy.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

import { A, B, activate, cast, counters, lands, pt, ref, settle, spawn, table, toHand, toLibrary, tokensNamed } from "./harness.js";

const rolls = (game: Game) => game.state.eventLog.flatMap((e) => (e.type === "dice-rolled" ? [e] : []));

describe("roll as it enters", () => {
  it("Neverwinter Hydra: X d6, rolled once, and that many +1/+1 counters", () => {
    for (const seed of [1, 2, 3]) {
      const { game } = table({ seed });
      lands(game, "Forest", 8);
      const hydra = toHand(game, "Neverwinter Hydra");
      cast(game, hydra, { x: 3 });
      const rolled = rolls(game);
      expect(rolled).toHaveLength(1);
      expect(rolled[0].sides).toBe(6);
      expect(rolled[0].player).toBe(A);
      expect(rolled[0].results).toHaveLength(3);
      const total = rolled[0].results.reduce((n, r) => n + r, 0);
      expect(total).toBeGreaterThanOrEqual(3);
      expect(game.state.objects[hydra].zone).toBe("battlefield");
      expect(counters(game, hydra)).toBe(total);
    }
  });

  it("with X of 0 nothing is rolled, and the 0/0 dies", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const hydra = toHand(game, "Neverwinter Hydra");
    cast(game, hydra, { x: 0 });
    expect(rolls(game)).toHaveLength(0);
    expect(game.state.objects[hydra].zone).toBe("graveyard");
  });

  it("is a roll like any other: an extra die with the lowest ignored, and a roll trigger", () => {
    const { game } = table({ seed: 5 });
    lands(game, "Forest", 6);
    spawn(game, "Pixie Guide");
    spawn(game, "Feywild Trickster");
    const hydra = toHand(game, "Neverwinter Hydra");
    cast(game, hydra, { x: 2 });
    const rolled = rolls(game);
    expect(rolled).toHaveLength(1);
    expect(rolled[0].results).toHaveLength(2);
    expect(rolled[0].ignored).toHaveLength(1);
    expect(counters(game, hydra)).toBe(rolled[0].results.reduce((n, r) => n + r, 0));
    expect(tokensNamed(game, "Faerie Dragon Token", A)).toBe(1);
  });

  it("Thief of Blood, cast: the counters come off as it enters and it gets one for each", () => {
    const { game } = table();
    lands(game, "Swamp", 6);
    const bears = spawn(game, "Grizzly Bears", B);
    game.state.objects[bears].counters = { "+1/+1": 2, stun: 1 };
    const thief = toHand(game, "Thief of Blood");
    cast(game, thief);
    expect(game.state.objects[bears].counters).toEqual({});
    expect(counters(game, thief)).toBe(3);
  });
});

/** What a token copy does as it enters is done once, as it does: not when it's first made to see
 * whether it has a choice to make, nor while it waits to enter. */
describe("a token copy, as it enters", () => {
  /** Alice creates a token that's a copy of `of`; its id. */
  const copy = (game: Game, of: ObjectId): ObjectId => {
    const before = new Set(game.battlefield);
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1 }, [ref(of)]);
    settle(game);
    const made = game.battlefield.filter((id) => !before.has(id));
    expect(made).toHaveLength(1);
    return made[0];
  };

  it("rolls its two dice for its base power and toughness, and no others", () => {
    const { game } = table({ seed: 3 });
    const whacker = spawn(game, "Vedalken Squirrel-Whacker", B);
    const before = rolls(game).length;
    const token = copy(game, whacker);
    const rolled = rolls(game).slice(before);
    expect(rolled.map((r) => [r.player, r.results.length])).toEqual([[A, 1], [A, 1]]);
    expect(pt(game, token)).toEqual({ power: rolled[0].results[0], toughness: rolled[1].results[0] });
  });

  it("takes the counters off as Thief of Blood enters, and gets one for each", () => {
    const { game } = table();
    const thief = spawn(game, "Thief of Blood", B);
    const bears = spawn(game, "Grizzly Bears", B);
    game.state.objects[bears].counters = { "+1/+1": 2, stun: 1 };
    const token = copy(game, thief);
    expect(game.state.objects[bears].counters).toEqual({});
    expect(counters(game, token)).toBe(3);
  });

  it("enters with the counters of a \"next time\" it is the first to meet (Storyweave)", () => {
    const { game } = table();
    const eidolon = spawn(game, "Eidolon of Blossoms");
    const saga = spawn(game, "The Eldest Reborn");
    lands(game, "Forest", 3);
    cast(game, toHand(game, "Storyweave"), { modes: [1], targets: [ref(saga)] });
    expect(game.state.activeReplacements).toHaveLength(1);
    expect(counters(game, copy(game, eidolon))).toBe(2);
    expect(game.state.activeReplacements).toHaveLength(0);
  });

  it("gives Tibalt's emblem, which plays what that Tibalt exiles", () => {
    const { game } = table();
    const tibalt = spawn(game, "Tibalt, Cosmic Impostor", B);
    const before = game.state.emblems.length;
    const token = copy(game, tibalt);
    expect(game.state.emblems.slice(before).map((e) => e.owner)).toEqual([A]);
    const top = toLibrary(game, "Grizzly Bears", B);
    activate(game, token, 0);
    lands(game, "Mountain", 2);
    expect(game.legalActions(A).some((o) => o.kind === "cast-spell" && o.card === top)).toBe(true);
  });
});
