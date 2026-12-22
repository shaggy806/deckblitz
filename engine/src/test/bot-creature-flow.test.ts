/**
 * "Whenever a creature you control enters" at the rate creatures have been
 * entering (`bot/creature-flow.ts`), where every such payoff was read as
 * firing once a round.
 */

import { describe, expect, it } from "vitest";

import { arrivalsUnder } from "../bot/creature-flow.js";
import { playerFeatures } from "../bot/features.js";
import type { Game } from "../game.js";
import type { JournalEntry } from "../journal.js";
import type { PlayerId } from "../primitives.js";
import { A, B, cast, spawn, table, toHand } from "./harness.js";

const CREATURE = { type: "creature" } as const;

/** Turn 13 of a four-player game, `entered` creatures having come in under
 * Alice on the turns named, one a mention: turns 9 to 12 are the last round. */
function played(entered: readonly { readonly turn: number; readonly name?: string; readonly player?: PlayerId }[], out: readonly string[] = []): Game {
  const { game } = table({ players: 4, life: 40 });
  const journal = game.state.journal!;
  // The engine's own record of each card entering, cast for real once, then
  // told as often and of whom the test wants.
  const records = new Map<string, JournalEntry>();
  for (const name of new Set(entered.map((e) => e.name ?? "Hill Giant"))) {
    const lands = Array.from({ length: 6 }, () => spawn(game, "Mountain", A));
    const card = toHand(game, name);
    cast(game, card, { player: A });
    records.set(name, journal.entries.find((e) => e.kind === "entered" && e.object === card)!);
    for (const id of [...lands, card]) game.debugMove(id, "exile");
  }
  for (const name of out) spawn(game, name, A);
  journal.entries = entered.map(({ turn, name = "Hill Giant", player = A }) => ({ ...records.get(name)!, turn, player }));
  game.state.turn.number = 13;
  return game;
}

const expected = (game: Game, player: PlayerId = A) => arrivalsUnder(game.state, game.registry, player)(CREATURE);
const rates = (game: Game) => {
  const { drawEngines, valueEngines, tokenEngines } = playerFeatures(game.state, game.registry, A, true, 99);
  return { draws: drawEngines, value: valueEngines, tokens: tokenEngines };
};

const every = [9, 10, 11, 12].map((turn) => ({ turn }));

describe("the creatures to expect", () => {
  it("go by the last round, half a creature for each and two thirds beside, once at least", () => {
    expect(expected(played([])).each).toBe(1);
    expect(expected(played([{ turn: 9 }])).each).toBeCloseTo(1.15);
    expect(expected(played(every)).each).toBeCloseTo(2.65);
  });

  it("are not this turn's, an earlier round's or another player's", () => {
    expect(expected(played([{ turn: 13 }, { turn: 8 }, { turn: 10, player: B }])).each).toBe(1);
    expect(expected(played([{ turn: 10, player: B }]), B).each).toBeCloseTo(1.15);
  });

  it("come on nearly every turn when they did all round, whoever's turn it was", () => {
    expect(expected(played([{ turn: 9 }, { turn: 9 }])).turns).toBe(1);
    expect(expected(played(every)).turns).toBe(3.2);
  });

  it("are once a round in a game's first turns, which show nothing yet", () => {
    const game = played(every);
    game.state.turn.number = 8;
    expect(expected(game)).toEqual({ each: 1, turns: 1 });
  });
});

describe("a payoff for creatures entering", () => {
  it("is worth more beside creatures that keep coming (Purphoros, Impact Tremors)", () => {
    for (const name of ["Purphoros, God of the Forge", "Impact Tremors"]) {
      expect(rates(played(every, [name])).value, name).toBeGreaterThan(1.9 * rates(played([], [name])).value);
    }
  });

  it("draws on each turn one came in, not for each (Ephara, God of the Polis)", () => {
    expect(rates(played([], ["Ephara, God of the Polis"])).draws).toBe(1);
    expect(rates(played([{ turn: 9 }, { turn: 9 }, { turn: 9 }, { turn: 9 }], ["Ephara, God of the Polis"])).draws).toBe(1);
    // Norin the Wary, back at every end step: the cap of a draw engine.
    expect(rates(played(every, ["Ephara, God of the Polis"])).draws).toBe(3);
  });

  it("counts the creatures it asks for (Lathliss, Dragon Queen's nontoken Dragons)", () => {
    const giants = rates(played(every, ["Lathliss, Dragon Queen"])).tokens;
    const dragons = rates(played(every.map((e) => ({ ...e, name: "Shivan Dragon" })), ["Lathliss, Dragon Queen"])).tokens;
    expect(giants).toBe(1);
    expect(dragons).toBeCloseTo(2.65);
  });

  it("leaves an engine of another kind as it was (Phyrexian Arena)", () => {
    expect(rates(played(every, ["Phyrexian Arena"])).draws).toBe(1);
    expect(rates(played([], ["Phyrexian Arena"])).draws).toBe(1);
  });
});
