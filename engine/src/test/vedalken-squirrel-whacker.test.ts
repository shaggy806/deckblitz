/**
 * Vedalken Squirrel-Whacker: "As this creature enters, roll a six-sided die
 * twice. Its base power becomes the first result and its base toughness
 * becomes the second result" (the replacement's `basePtFromRolls`, two rolls
 * of one die each, asked one at a time) and "If you would roll one or more
 * six-sided dice, instead roll them and you may exchange one result with this
 * creature's base power or base toughness" (`StaticAbility.exchangesRoll`,
 * offered with the roll's shifts: the die takes the base value, the creature
 * the die's). Rolls come from the seeded stream, so each test reads them off
 * the `dice-rolled` events or the question asked.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

import { A, cast, lands, pt, table, toHand, type Table } from "./harness.js";

const WHACKER = "Vedalken Squirrel-Whacker";
const rolls = (game: Game) => game.state.eventLog.flatMap((e) => (e.type === "dice-rolled" ? [e] : []));

/** The exchange or shift question up, if one is. */
function asked(game: Game): readonly string[] | undefined {
  const awaiting = game.state.awaiting;
  return awaiting?.kind === "choose-modes" && awaiting.shiftRoll !== undefined ? awaiting.modes.map((m) => m.text) : undefined;
}

function answer(game: Game, index: number | null): void {
  game.dispatch({ type: "choose-modes", player: A, modes: index === null ? [] : [index] });
}

/** A Whacker cast and on the battlefield, its enter rolls made. */
function whacker(t: Table): ObjectId {
  lands(t.game, "Island", 4);
  const id = toHand(t.game, WHACKER);
  cast(t.game, id);
  return id;
}

const D6: EffectSpec = { kind: "roll-dice", sides: 6 };

describe("Vedalken Squirrel-Whacker", () => {
  it("enters with base power and toughness from two rolls, one die each, its own exchange not offered", () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = table({ seed });
      const id = whacker(t);
      const rolled = rolls(t.game);
      expect(rolled.map((r) => r.results.length)).toEqual([1, 1]);
      expect(rolled.every((r) => r.sides === 6)).toBe(true);
      expect(t.game.state.objects[id].zone).toBe("battlefield");
      expect(pt(t.game, id)).toEqual({ power: rolled[0].results[0], toughness: rolled[1].results[0] });
      expect(asked(t.game)).toBeUndefined();
    }
  });

  it("a d6 rolled with it out: exchange one result with its base power", () => {
    for (let seed = 1; seed < 200; seed += 1) {
      const t = table({ seed });
      const id = whacker(t);
      const before = pt(t.game, id);
      t.game.debugApplyEffect(A, D6);
      const texts = asked(t.game);
      if (texts === undefined) continue; // the die matched both: nothing to exchange
      const die = rolls(t.game).length; // asked before its event
      expect(die).toBe(2);
      const index = texts.findIndex((text) => text.endsWith(`base power, ${before.power}`));
      if (index < 0) continue;
      const result = Number(/the (\d+)/.exec(texts[index])?.[1]);
      answer(t.game, index);
      // Once a roll: nothing more asked.
      expect(asked(t.game)).toBeUndefined();
      const last = rolls(t.game).at(-1);
      expect(last?.results[0]).toBe(result);
      expect((last?.results[0] ?? 0) + (last?.shifts?.[0] ?? 0)).toBe(before.power);
      expect(pt(t.game, id)).toEqual({ power: result, toughness: before.toughness });
      return;
    }
    throw new Error("no seed offered a power exchange");
  });

  it("declining keeps both as they were", () => {
    for (let seed = 1; seed < 200; seed += 1) {
      const t = table({ seed });
      const id = whacker(t);
      const before = pt(t.game, id);
      t.game.debugApplyEffect(A, D6);
      if (asked(t.game) === undefined) continue;
      answer(t.game, null);
      const last = rolls(t.game).at(-1);
      expect(last?.shifts).toBeUndefined();
      expect(pt(t.game, id)).toEqual(before);
      return;
    }
    throw new Error("no seed asked");
  });

  it("a d20 is no six-sided die: nothing offered", () => {
    const t = table({ seed: 5 });
    whacker(t);
    t.game.debugApplyEffect(A, { kind: "roll-dice", sides: 20 });
    expect(asked(t.game)).toBeUndefined();
  });

  it("another Whacker's enter rolls can be exchanged by the one already out", () => {
    for (let seed = 1; seed < 200; seed += 1) {
      const t = table({ seed });
      const first = whacker(t);
      const before = pt(t.game, first);
      lands(t.game, "Island", 4);
      const second = toHand(t.game, WHACKER);
      cast(t.game, second, { settle: false });
      t.game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
      const texts = asked(t.game);
      if (texts === undefined) continue;
      const index = texts.findIndex((text) => text.endsWith(`base toughness, ${before.toughness}`));
      if (index < 0) continue;
      const result = Number(/the (\d+)/.exec(texts[index])?.[1]);
      answer(t.game, index);
      t.game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
      // Decline whatever the second roll offers.
      while (asked(t.game) !== undefined) {
        answer(t.game, null);
        t.game.advanceUntil((s) => s.awaiting !== null || s.zones.shared.stack.length === 0);
      }
      expect(pt(t.game, first)).toEqual({ power: before.power, toughness: result });
      // The second's power is the first roll as exchanged: the first's old toughness.
      expect(pt(t.game, second).power).toBe(before.toughness);
      return;
    }
    throw new Error("no seed offered a toughness exchange");
  });
});
