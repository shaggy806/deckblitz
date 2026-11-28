/**
 * `CardFilter.dealtDamageToSourceThisTurn`: a creature that dealt damage this
 * turn, in its stint now (rule 400.7), to the permanent applying the filter,
 * read off that permanent's damage record — live, or as it last existed on
 * the battlefield once it has died (603.10a). Giant Albatross's and Brine
 * Hag's "each creature that dealt damage to this creature this turn".
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { B, lands, life, nextTurn, pt, ref, settle, spawn, table, zone } from "./harness.js";

/** `by` deals `amount` noncombat damage to `to`; with `lethal`, the
 * state-based actions then put it into its graveyard. */
function deal(game: Game, by: ObjectId, to: ObjectId, amount: number, lethal = false): void {
  game.debugApplyEffect(game.state.objects[by].controller, { kind: "damage", target: 0, amount }, [ref(to)], { source: by });
  if (lethal) game.advanceUntil((s) => s.objects[to].zone === "graveyard");
  else settle(game);
}

/** Answer the `choose-modes` waiting: yes (mode 0) or no. */
function answer(game: Game, yes: boolean): void {
  game.advanceUntil((s) => s.awaiting !== null);
  const awaiting = game.state.awaiting;
  if (awaiting?.kind !== "choose-modes") throw new Error(`expected a question, got ${awaiting?.kind}`);
  game.dispatch({ type: "choose-modes", player: awaiting.player, modes: yes ? [0] : [] });
}

describe("Giant Albatross", () => {
  const board = () => {
    const t = table();
    const bird = spawn(t.game, "Giant Albatross");
    lands(t.game, "Island", 2);
    const bears = spawn(t.game, "Grizzly Bears", B);
    const giant = spawn(t.game, "Hill Giant", B);
    const elves = spawn(t.game, "Llanowar Elves", B);
    return { ...t, bird, bears, giant, elves };
  };

  it("destroys each creature that damaged it this turn whose controller doesn't pay 2 life", () => {
    const { game, bird, bears, giant, elves } = board();
    // The Bears' 1 doesn't kill it (a 2/2 with its counter); the Giant's does.
    game.state.objects[bird].counters = { "+1/+1": 1 };
    deal(game, bears, bird, 1);
    expect(zone(game, bird)).toBe("battlefield");
    deal(game, giant, bird, 3, true);
    expect(zone(game, bird)).toBe("graveyard");
    answer(game, true); // pay {1}{U}
    answer(game, true); // Bob keeps the Bears for 2 life
    answer(game, false); // …and not the Giant
    settle(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, giant)).toBe("graveyard");
    expect(zone(game, elves)).toBe("battlefield");
    expect(life(game, B)).toBe(18);
  });

  it("does nothing if you don't pay", () => {
    const { game, bird, giant } = board();
    deal(game, giant, bird, 3, true);
    answer(game, false);
    settle(game);
    expect(zone(game, giant)).toBe("battlefield");
  });

  it("counts only this turn's damage, from a creature still the same object (rule 400.7)", () => {
    const { game, bird, bears, giant } = board();
    game.state.objects[bird].counters = { "+1/+1": 2 };
    deal(game, bears, bird, 1);
    nextTurn(game);
    deal(game, giant, bird, 1);
    game.debugApplyEffect(B, { kind: "flicker", target: 0 }, [ref(giant)]);
    settle(game);
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(bird)]);
    game.advanceUntil((s) => s.awaiting !== null || (s.zones.shared.stack.length === 0 && s.pendingTriggers.length === 0));
    // Asked whether to pay, with nobody to destroy.
    if (game.state.awaiting !== null) answer(game, true);
    settle(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, giant)).toBe("battlefield");
    expect(life(game, B)).toBe(20);
  });
});

describe("Brine Hag", () => {
  it("makes each creature that dealt damage to it this turn a 0/2, indefinitely", () => {
    const { game } = table();
    const hag = spawn(game, "Brine Hag");
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", B);
    const elves = spawn(game, "Llanowar Elves", B);
    deal(game, bears, hag, 1);
    deal(game, giant, hag, 3, true);
    expect(zone(game, hag)).toBe("graveyard");
    settle(game);
    expect(pt(game, bears)).toEqual({ power: 0, toughness: 2 });
    expect(pt(game, giant)).toEqual({ power: 0, toughness: 2 });
    expect(pt(game, elves)).toEqual({ power: 1, toughness: 1 });
    nextTurn(game);
    nextTurn(game);
    expect(pt(game, giant)).toEqual({ power: 0, toughness: 2 });
  });
});
