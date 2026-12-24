/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about what one instruction does to several players or
 * permanents at once, and what hears it: "one or more" goes off once for it
 * (rules 603.2c, 608.2f), and "for the first time" isn't used up by a part.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  activate,
  B,
  cast,
  counters,
  enter,
  hand,
  lands,
  life,
  nextTurn,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toStep,
} from "./harness.js";

/** `by` carries out `spec`, and what it set off settles. */
const apply = (game: Game, by: PlayerId, spec: unknown, targets: readonly (PlayerId | ObjectId)[] = []): void => {
  game.debugApplyEffect(by, spec as never, targets.map(ref));
  settle(game);
};

describe("token copies one instruction makes are created together (rules 608.2f, 603.2c)", () => {
  it("Kambal, Profiteering Mayor: its own copies of an opponent's two Goblins drain once", () => {
    // One Goblin: one copy, one drain.
    const one = table();
    spawn(one.game, "Kambal, Profiteering Mayor");
    one.game.debugApplyEffect(B, { kind: "create-token", token: "Goblin Token", count: 1 });
    settle(one.game);
    expect(tokensNamed(one.game, "Goblin Token", A)).toBe(1);
    expect([life(one.game), life(one.game, B)]).toEqual([21, 19]);

    const { game } = table();
    spawn(game, "Kambal, Profiteering Mayor");
    lands(game, "Mountain", 2, B);
    toStep(game, "precombat-main", B);
    cast(game, toHand(game, "Dragon Fodder", B), { player: B });
    expect(tokensNamed(game, "Goblin Token", B)).toBe(2);
    expect(tokensNamed(game, "Goblin Token", A)).toBe(2);
    expect([life(game), life(game, B)]).toEqual([21, 19]);
  });

  it("Second Harvest: a copied Soul Warden sees the copied Soldier enter with it, whichever was there first", () => {
    const gained = (order: "warden first" | "soldier first"): number => {
      const { game } = table();
      lands(game, "Forest", 4);
      const warden = spawn(game, "Soul Warden");
      const soldier = (): void => apply(game, A, { kind: "create-token", token: "Soldier Token", count: 1 });
      const copy = (): void => apply(game, A, { kind: "create-token-copy", of: 0, count: 1 }, [warden]);
      for (const make of order === "warden first" ? [copy, soldier] : [soldier, copy]) make();
      const before = life(game);
      cast(game, toHand(game, "Second Harvest"));
      return life(game) - before;
    };
    // The two Wardens there already see two creatures each, the new one the new Soldier.
    expect(gained("warden first")).toBe(5);
    expect(gained("soldier first")).toBe(5);
  });

  it("Kindred Charge: 'exile them at the beginning of the next end step' is one ability over the copies of both creatures (rule 603.7)", () => {
    const { game, a } = table();
    // "Whenever one or more other creatures you control leave the battlefield without dying, draw a card."
    spawn(game, "Dour Port-Mage");
    spawn(game, "Llanowar Elves");
    spawn(game, "Elvish Mystic");
    lands(game, "Mountain", 6);
    a.chooseCreatureTypeFn = () => "Elf";
    cast(game, toHand(game, "Kindred Charge"));
    expect([tokensNamed(game, "Llanowar Elves", A), tokensNamed(game, "Elvish Mystic", A)]).toEqual([1, 1]);
    const before = hand(game).length;
    nextTurn(game, "upkeep");
    expect([tokensNamed(game, "Llanowar Elves", A), tokensNamed(game, "Elvish Mystic", A)]).toEqual([0, 0]);
    expect(hand(game).length).toBe(before + 1);
  });

  it("Impulsive Pilferer: encore's tokens, one for each opponent, are one creation", () => {
    const { game } = table({ players: 4 });
    const staff = spawn(game, "Staff of the Storyteller"); // "whenever you create one or more creature tokens"
    spawn(game, "Peregrin Took"); // "… those tokens plus an additional Food token are created instead"
    const pilferer = toGraveyard(game, "Impulsive Pilferer");
    lands(game, "Mountain", 4);
    activate(game, pilferer, 0);
    expect(tokensNamed(game, "Impulsive Pilferer", A)).toBe(3);
    expect(counters(game, staff, "story")).toBe(1);
    expect(tokensNamed(game, "Food Token", A)).toBe(1);
  });
});
