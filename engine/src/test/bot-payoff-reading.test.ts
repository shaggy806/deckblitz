/**
 * Which of two cards is the other's payoff, read off the deck reading
 * (`bot/payoff-reading.ts`, what `EvalBotOptions.payoffReading` asks): a
 * permanent with a trigger for what another card does as it is cast or
 * enters. The two pairs are the EDHREC average-deck survey's
 * replayed wrong orders (2026-12-14, `docs/plans/deck-knowledge-survey.md`).
 */
import { describe, expect, it } from "vitest";
import { readingPays } from "../bot/payoff-reading.js";
import { table } from "./harness.js";

describe("readingPays", () => {
  const { game } = table();
  const pays = (payoff: string, enabler: string): boolean => readingPays(game.registry, payoff, enabler);

  it("reads a token payoff fed by a creature whose enters ability makes the tokens", () => {
    expect(pays("Caretaker's Talent", "Hare Apparent")).toBe(true);
    expect(pays("Hare Apparent", "Caretaker's Talent")).toBe(false);
  });

  it("reads a death payoff fed by an enters sacrifice", () => {
    expect(pays("Morbid Opportunist", "Merciless Executioner")).toBe(true);
    expect(pays("Merciless Executioner", "Morbid Opportunist")).toBe(false);
  });

  it("says nothing of a card that only is the event, a static, or an unknown name", () => {
    // A creature entering is `payoffFirst`'s own enters kind, asked of the live card.
    expect(pays("Caretaker's Talent", "Centaur Courser")).toBe(false);
    expect(pays("Morbid Opportunist", "Grizzly Bears")).toBe(false);
    // An anthem reads the board whenever it is asked: no order to get right.
    expect(pays("Glorious Anthem", "Hare Apparent")).toBe(false);
    expect(pays("Caretaker's Talent", "No Such Card")).toBe(false);
    expect(pays("Caretaker's Talent", "Caretaker's Talent")).toBe(false);
  });
});
