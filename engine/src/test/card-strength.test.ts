/**
 * What `bot:strength` reads out of its games (`scripts/card-strength-stats.mjs`),
 * asked of made-up ones in which it is known what each card does.
 */
import { describe, expect, it } from "vitest";

// @ts-expect-error a plain script, without types
import { castAgainstHeld, effects, goesWith, onceCast, placed, repeats, shrunk } from "../../scripts/card-strength-stats.mjs";
// @ts-expect-error a plain script, without types
import { rng } from "../../scripts/redeal.mjs";

interface Effect {
  readonly name: string;
  readonly n: number;
  readonly points: number;
  readonly error: number;
}
interface Row {
  readonly g: number;
  readonly win: number;
  readonly deal: readonly { readonly h: readonly number[]; readonly l: readonly number[] }[];
  readonly decks?: readonly number[];
}

const entries = Array.from({ length: 30 }, (_, i) => `card ${i}`);

/** `games` games of four seats, each dealt three cards in hand and `top` more,
 * won by a draw weighted by `worth` of what the seat was dealt and its deck. */
function dealt(games: number, worth: (cards: readonly number[], deck: number) => number, deckOf?: (roll: () => number) => number, holds = (_deck: number, _card: number) => true): Row[] {
  const roll: () => number = rng(5);
  return Array.from({ length: games }, (_, g) => {
    const decks = Array.from({ length: 4 }, () => deckOf?.(roll) ?? 0);
    const deal = decks.map((deck) => {
      const cards = entries.map((_, i) => i).filter((i) => holds(deck, i)).map((i) => ({ i, at: roll() })).sort((a, b) => a.at - b.at).slice(0, 14).map((x) => x.i);
      return { h: cards.slice(0, 3), l: cards.slice(3) };
    });
    const weights = deal.map(({ h, l }, seat) => worth([...h, ...l.slice(0, 8)], decks[seat]));
    let left = roll() * weights.reduce((a, b) => a + b, 0);
    const win = weights.findIndex((w) => (left -= w) <= 0);
    return { g, win, deal, ...(deckOf === undefined ? {} : { decks }) };
  });
}

const of = (list: readonly Effect[], card: number): Effect => list[card];

describe("card strength, by the shuffle", () => {
  it("finds the card that wins games and the one that loses them, and leaves the rest near nothing", () => {
    const rows = dealt(6000, (cards) => (cards.includes(0) ? 2 : 1) * (cards.includes(1) ? 0.5 : 1));
    const list: Effect[] = effects(entries, rows);

    expect(of(list, 0).points).toBeGreaterThan(8);
    expect(of(list, 1).points).toBeLessThan(-8);
    const rest = list.slice(2);
    expect(rest.filter((x) => Math.abs(x.points) > x.error).length).toBeLessThan(6); // one in twenty, by luck
    expect(repeats(entries, rows)).toBeGreaterThan(0.8);
  });

  it("counts a card only where it was dealt early: deeper in the library it did nothing yet", () => {
    const rows = dealt(3000, () => 1).map((row) => ({ ...row, win: row.deal.findIndex(({ l }) => l.slice(8).includes(0)) }));

    // The seat with the card at the bottom of what is noted won each time; the card isn't credited.
    expect(of(effects(entries, rows), 0).points).toBeLessThan(0);
    expect(of(effects(entries, rows, { deep: 11 }), 0).points).toBeGreaterThan(10);
  });

  it("doesn't credit a card with the strong deck it is always in", () => {
    // Deck 1 wins twice as often, and alone holds card 0, which does nothing.
    const rows = dealt(6000, (_cards, deck) => (deck === 1 ? 2 : 1), (roll) => (roll() < 0.5 ? 1 : 0), (deck, card) => card !== 0 || deck === 1);

    expect(Math.abs(of(effects(entries, rows), 0).points)).toBeLessThan(3);
    const asOneTable = rows.map(({ decks: _, ...row }) => row);
    expect(of(effects(entries, asOneTable), 0).points).toBeGreaterThan(5);
  });

  it("sets a card in a real deck against the deck's other seats, not against a share it is part of", () => {
    // Every seat has the same deck, so both ways of asking are one question.
    const rows = dealt(6000, (cards) => (cards.includes(0) ? 2 : 1), () => 0);
    const asOneTable = rows.map(({ decks: _, ...row }) => row);
    const [inDecks, atTables]: Effect[] = [of(effects(entries, rows), 0), of(effects(entries, asOneTable), 0)];

    expect(atTables.points).toBeGreaterThan(8);
    expect(Math.abs(inDecks.points - atTables.points)).toBeLessThan(0.5);
  });

  it("gives something for lasting, the longer the more", () => {
    const row = { win: 2, out: [9, 30, 0, 21] };
    expect([0, 1, 2, 3].map((seat) => placed(row, seat))).toEqual([0, 0.4, 1, 0.15]);
    // A draw: the two still in it come after nobody.
    const drawn = { win: -1, out: [9, 0, 0, 21] };
    expect([0, 1, 2, 3].map((seat) => placed(drawn, seat))).toEqual([0, 0.4, 0.4, 0]);
  });

  it("names the card the dropped games go with", () => {
    // Where some seat cast card 2, half the games are drawn; elsewhere one in fifty.
    const roll: () => number = rng(21);
    const rows = dealt(3000, () => 1).map((row) => {
      const cast = row.deal.map(({ h }) => Object.fromEntries(h.map((at) => [at, 5])));
      return { ...row, cast, win: roll() < (cast.some((c) => c[2] !== undefined) ? 0.5 : 0.02) ? -1 : row.win };
    });
    const found: { name: string; share: number }[] = goesWith(entries, rows, (row: Row) => row.win < 0);

    expect(found[0].name).toBe("card 2");
    expect(found[0].share).toBeGreaterThan(40);
    expect(found.length).toBeLessThan(4);
  });

  it("tells those who cast a card from those who held it", () => {
    // Whoever casts card 0 wins half as often; card 1 is cast as often and does nothing.
    const roll: () => number = rng(9);
    const rows = dealt(4000, () => 1).map((row) => {
      const cast = row.deal.map(({ h, l }) => Object.fromEntries([...h, ...l].filter((at) => at < 2 && roll() < 0.5).map((at) => [at, 5])));
      const loses = row.win >= 0 && cast[row.win][0] !== undefined && roll() < 0.5;
      return { ...row, cast, win: loses ? -1 : row.win };
    });
    const list: { name: string; cast: number; held: number; points: number; error: number }[] = castAgainstHeld(entries, rows);

    expect(list.map((x) => x.name)).toEqual(["card 0", "card 1"]); // the rest are never cast
    expect(list[0].points).toBeLessThan(-8);
    expect(Math.abs(list[1].points)).toBeLessThan(list[1].error * 1.5);
  });

  it("shares what being dealt a card adds over the times it was cast", () => {
    // Cards 0 and 1 win the same once cast; card 1 is cast half as often, as a dear one is.
    const roll: () => number = rng(13);
    const plain = dealt(6000, () => 1);
    const rows = plain.map((row) => {
      const cast = row.deal.map(({ h, l }) => Object.fromEntries([...h, ...l].filter((at) => at === 0 || (at === 1 && roll() < 0.5)).map((at) => [at, 5])));
      const weight = cast.map((c) => (c[0] === undefined ? 1 : 2) * (c[1] === undefined ? 1 : 2));
      let left = roll() * weight.reduce((a, b) => a + b, 0);
      return { ...row, cast, win: weight.findIndex((w) => (left -= w) <= 0) };
    });
    const [always, half, never]: { share: number; points: number; cast: number | null }[] = onceCast(effects(entries, rows), rows, 0);

    expect(half.points).toBeLessThan(always.points * 0.7);
    expect(half.share).toBeCloseTo(0.5, 1);
    expect(Math.abs(half.cast! - always.cast!)).toBeLessThan(4);
    expect(never.cast).toBeNull();
  });

  it("gives a card a few seats had, all of them losers, no error of nothing", () => {
    // Card 3 dealt to nobody but losers, thirty of them, some past the eighth draw.
    let left = 30;
    const rows = dealt(1000, () => 1).map((row) => ({
      ...row,
      deal: row.deal.map(({ h, l }, seat) => {
        const drop = (ids: readonly number[]): number[] => ids.map((at) => (at !== 3 ? at : seat !== row.win && (left -= 1) >= 0 ? at : -1));
        return { h: drop(h), l: drop(l) };
      }),
    }));
    const lost: { n: number; points: number; error: number } = effects(entries, rows)[3];

    expect(lost.n).toBeGreaterThan(15);
    expect(lost.points).toBeLessThan(-20);
    expect(lost.error).toBeGreaterThan(6);
  });

  it("draws in what the error could have made, the more of it the further", () => {
    const [sure, unsure]: { best: number }[] = shrunk([
      { name: "a", n: 1, points: 10, error: 1 },
      { name: "b", n: 1, points: 10, error: 12 },
      { name: "c", n: 1, points: -10, error: 1 },
      { name: "d", n: 1, points: -10, error: 1 },
    ]);

    expect(sure.best).toBeGreaterThan(9);
    expect(unsure.best).toBeLessThan(sure.best);
    expect(unsure.best).toBeGreaterThan(0);
  });
});
