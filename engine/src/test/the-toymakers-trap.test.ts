/**
 * The Toymaker's Trap: "secretly choose a number between 1 and 5 that hasn't
 * been chosen. If you do, an opponent guesses which number you chose …" — a
 * secret `vote` of numbers, yours `fresh` (never one chosen for this
 * permanent before, `GameObject.numbersChosen`), the guess any of 1-5.
 */
import { describe, expect, it } from "vitest";

import { withHiddenCards } from "../bot/determinize.js";
import type { Game } from "../game.js";
import { A, B, life, registryOf, settle, spawn, table, toStep, zone } from "./harness.js";

/** To A's next upkeep, with the trigger resolved. */
const toUpkeep = (game: Game): void => {
  toStep(game, "upkeep");
  settle(game);
};

describe("The Toymaker's Trap", () => {
  it("a wrong guess: they lose life equal to their guess and you draw", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    a.chooseNumberFn = () => 3;
    b.chooseNumberFn = () => 2;
    const hand = game.state.zones.perPlayer[A].hand.length;
    toUpkeep(game);
    expect(life(game, B)).toBe(18);
    // The upkeep's draw is still to come: one card, from the wrong guess.
    expect(game.state.zones.perPlayer[A].hand.length).toBe(hand + 1);
    expect(zone(game, trap)).toBe("battlefield");
    expect(game.state.objects[trap].numbersChosen?.numbers).toEqual([3]);
  });

  it("a right guess: sacrifice it", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    a.chooseNumberFn = () => 4;
    b.chooseNumberFn = () => 4;
    toUpkeep(game);
    expect(zone(game, trap)).toBe("graveyard");
    expect(life(game, B)).toBe(20);
  });

  it("never offers you a number chosen before; the guess may be any of them", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    const mine: (readonly number[] | undefined)[] = [];
    const theirs: (readonly number[] | undefined)[] = [];
    const picks = [1, 2];
    a.chooseNumberFn = (_v, offer) => {
      mine.push(offer.except);
      expect([offer.min, offer.max]).toEqual([1, 5]);
      return picks[mine.length - 1] ?? 5;
    };
    b.chooseNumberFn = (_v, offer) => {
      theirs.push(offer.except);
      return 5;
    };
    toUpkeep(game);
    toUpkeep(game);
    expect(mine).toEqual([undefined, [1]]);
    expect(theirs).toEqual([undefined, undefined]);
    expect(game.state.objects[trap].numbersChosen?.numbers).toEqual([1, 2]);
    // Both guesses of 5 wrong: 5 life each.
    expect(life(game, B)).toBe(10);
  });

  it("with all five chosen, nothing is asked and nothing happens", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    game.state.objects[trap].numbersChosen = { stint: game.state.objects[trap].zoneChangeCount ?? 0, numbers: [1, 2, 3, 4, 5] };
    let asked = false;
    a.chooseNumberFn = () => {
      asked = true;
      return 1;
    };
    b.chooseNumberFn = () => {
      asked = true;
      return 1;
    };
    const hand = game.state.zones.perPlayer[A].hand.length;
    toUpkeep(game);
    expect(asked).toBe(false);
    expect(life(game, B)).toBe(20);
    expect(game.state.zones.perPlayer[A].hand.length).toBe(hand);
    expect(zone(game, trap)).toBe("battlefield");
  });

  it("a new object remembers no numbers (its ruling)", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    a.chooseNumberFn = () => 3;
    b.chooseNumberFn = () => 1;
    toUpkeep(game);
    game.debugMove(trap, "exile");
    game.debugMove(trap, "battlefield");
    let offered: readonly number[] | undefined = [0];
    a.chooseNumberFn = (_v, offer) => {
      offered = offer.except;
      return 3;
    };
    toUpkeep(game);
    expect(offered).toBeUndefined();
  });

  it("a bot guessing doesn't see the number: its copy holds a stand-in", () => {
    const { game, a, b } = table();
    const trap = spawn(game, "The Toymaker's Trap");
    game.state.objects[trap].numbersChosen = { stint: game.state.objects[trap].zoneChangeCount ?? 0, numbers: [1, 2] };
    a.chooseNumberFn = () => 3;
    const standIns = new Set<number>();
    let own: number | undefined;
    b.chooseNumberFn = (view) => {
      const real = view.state.voting?.[trap]?.votes;
      expect(real?.map((vote) => vote.choice)).toEqual([{ number: 3 }]);
      // Over twenty turns' deals: never one of the numbers chosen before.
      for (let turn = 1; turn <= 20; turn++) {
        const state = { ...view.state, turn: { ...view.state.turn, number: turn } };
        const seen = withHiddenCards(state, registryOf(game), B).voting?.[trap]?.votes[0]?.choice;
        if (seen !== undefined && "number" in seen) standIns.add(seen.number);
      }
      // A's own copy keeps its own number.
      const mine = withHiddenCards(view.state, registryOf(game), A).voting?.[trap]?.votes[0]?.choice;
      if (mine !== undefined && "number" in mine) own = mine.number;
      return 5;
    };
    toUpkeep(game);
    expect([...standIns].sort()).toEqual([3, 4, 5]);
    expect(own).toBe(3);
  });
});
