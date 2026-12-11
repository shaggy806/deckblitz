import { describe, expect, it } from "vitest";

import { blockersInHand, crackback } from "../bot/combat-math.js";
import type { Game } from "../game.js";
import { A, B, spawn, table, toHand } from "./harness.js";

/**
 * `blockersInHand` (`bot/combat-math.ts`): in our own combat, a creature card
 * in hand that our untapped lands pay for is a blocker in the swing back,
 * since the second main phase is still to come (a random-deck hunt,
 * 2026-12-11, `docs/bot-misplays.md`).
 */
const namesOf = (game: Game): string[] =>
  blockersInHand(game.state, game.registry, A).map((c) => game.state.objects[c.id]?.cardName ?? "");

/** A table in alice's own combat, `forests` untapped Forests on her side. */
function inCombat(forests: number): Game {
  const { game } = table({ openingHandSize: 0 });
  for (let i = 0; i < forests; i += 1) spawn(game, "Forest");
  game.state.turn.step = "declare-attackers";
  return game;
}

describe("creatures in hand as the swing back's blockers", () => {
  it("counts what the untapped lands pay for, the cheapest first", () => {
    const game = inCombat(6);
    toHand(game, "Craw Wurm"); // {4}{G}{G}: no mana left for it
    toHand(game, "Grizzly Bears");
    toHand(game, "Giant Spider"); // {3}{G}
    expect(namesOf(game).sort()).toEqual(["Giant Spider", "Grizzly Bears"].sort());
  });

  it("leaves out a card whose colours the lands can't make", () => {
    const game = inCombat(4);
    toHand(game, "Hill Giant"); // {3}{R}
    expect(namesOf(game)).toEqual([]);
  });

  it("leaves out tapped lands", () => {
    const game = inCombat(1);
    spawn(game, "Forest", A, { tapped: true });
    toHand(game, "Grizzly Bears");
    expect(namesOf(game)).toEqual([]);
  });

  it("counts nothing in the crackback outside our own combat", () => {
    const game = inCombat(4);
    spawn(game, "Hill Giant", B);
    toHand(game, "Giant Spider");
    game.state.turn.step = "postcombat-main";
    expect(crackback(game.state, game.registry, A, 1).damage).toBe(3);
  });

  it("blocks in the crackback's count", () => {
    const game = inCombat(4);
    spawn(game, "Hill Giant", B);
    const open = crackback(game.state, game.registry, A, 1).damage;
    toHand(game, "Giant Spider");
    const held = crackback(game.state, game.registry, A, 1).damage;
    expect(open).toBe(3);
    expect(held).toBe(0);
  });
});
