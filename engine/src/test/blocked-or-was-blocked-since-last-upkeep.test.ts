/**
 * "If it has blocked or been blocked since your last upkeep" (Wiitigo):
 * `turn-history`'s `"blockers"` and `"blocked-attackers"` journal words (the
 * second the `blocked` entry read for the attacker, rule 509.1h) over the
 * window `"since-your-last-upkeep"`, about this creature alone (`selfOnly`).
 */
import { describe, expect, it } from "vitest";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, attack, cast, counters, lands, nextTurn, settle, spawn, table, toHand, toStep } from "./harness.js";

const wiitigo = (game: Game): ObjectId => {
  lands(game, "Forest", 6);
  const card = toHand(game, "Wiitigo");
  cast(game, card);
  settle(game);
  return card;
};

/** On to A's next upkeep, its trigger resolved. */
const toAUpkeep = (game: Game): void => {
  nextTurn(game);
  nextTurn(game, "draw");
};

describe("Wiitigo", () => {
  it("enters with six +1/+1 counters, and loses one at an upkeep it neither blocked nor was blocked", () => {
    const { game } = table();
    const yeti = wiitigo(game);
    expect(counters(game, yeti)).toBe(6);
    toAUpkeep(game);
    expect(counters(game, yeti)).toBe(5);
  });

  it("was blocked: a counter goes on", () => {
    const { game, a, b } = table();
    const yeti = wiitigo(game);
    toAUpkeep(game); // 5, and no longer summoning sick
    const bears = spawn(game, "Grizzly Bears", B);
    toStep(game, "precombat-main");
    b.declareBlockersFn = () => [{ blocker: bears, attacker: yeti }];
    attack(game, a, [yeti]);
    a.declareAttackersFn = () => [];
    toAUpkeep(game);
    expect(counters(game, yeti)).toBe(6);
  });

  it("attacked unblocked: attacking alone isn't enough", () => {
    const { game, a } = table();
    const yeti = wiitigo(game);
    toAUpkeep(game);
    toStep(game, "precombat-main");
    attack(game, a, [yeti]);
    a.declareAttackersFn = () => [];
    toAUpkeep(game);
    expect(counters(game, yeti)).toBe(4);
  });

  it("blocked during an opponent's turn: a counter goes on", () => {
    const { game, a, b } = table();
    const yeti = wiitigo(game);
    const giant = spawn(game, "Hill Giant", B);
    nextTurn(game);
    a.declareBlockersFn = () => [{ blocker: yeti, attacker: giant }];
    attack(game, b, [giant], A);
    toStep(game, "end", B);
    nextTurn(game, "draw");
    expect(counters(game, yeti)).toBe(7);
  });

  it("another creature being blocked isn't this one", () => {
    const { game, a, b } = table();
    const yeti = wiitigo(game);
    const elf = spawn(game, "Llanowar Elves");
    const bears = spawn(game, "Grizzly Bears", B);
    b.declareBlockersFn = () => [{ blocker: bears, attacker: elf }];
    attack(game, a, [elf]);
    a.declareAttackersFn = () => [];
    toAUpkeep(game);
    expect(counters(game, yeti)).toBe(5);
  });
});
