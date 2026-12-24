import { describe, expect, it } from "vitest";

import { BUILTIN_CARDS } from "../cards/generated.js";
import { B, enter, hand, spawn, table } from "./harness.js";

/**
 * "Whenever a creature you control enters" is heard whoever's turn it is.
 * Fifteen cards said `who: "you"` for it, which for a permanent meant "it's
 * your turn": a Briarpack Alpha cast with flash in Bob's turn drew nothing off
 * Elemental Bond.
 */
describe("whenever a permanent you control enters, in another player's turn", () => {
  const inBobsTurn = () => {
    const seats = table({ openingHandSize: 0 });
    seats.game.advanceUntil((s) => s.turnOrder[s.turn.activePlayerIndex] === B && s.turn.step === "precombat-main" && s.priority.holder === B);
    return seats;
  };

  it("draws a card for Elemental Bond and Guardian Project", () => {
    const { game } = inBobsTurn();
    spawn(game, "Elemental Bond");
    spawn(game, "Guardian Project");
    const before = hand(game).length;
    enter(game, "Craw Wurm");
    expect(hand(game).length).toBe(before + 2);
    enter(game, "Craw Wurm", B);
    expect(hand(game).length).toBe(before + 2);
  });

  it("makes a Saproling for Sporemound, and none for an opponent's land in your own turn", () => {
    const tokens = (game: ReturnType<typeof table>["game"]) => game.battlefield.filter((id) => game.state.objects[id].cardName === "Saproling Token").length;
    const { game } = inBobsTurn();
    spawn(game, "Sporemound");
    enter(game, "Forest");
    expect(tokens(game)).toBe(1);
    const { game: yours } = table({ openingHandSize: 0 });
    spawn(yours, "Sporemound");
    enter(yours, "Forest", B);
    expect(tokens(yours)).toBe(0);
  });

  it("is written `you-control` on every card: `you` there is a player", () => {
    const wrong = new Set<string>();
    const visit = (value: unknown, card: string): void => {
      if (value === null || typeof value !== "object") return;
      const { on, who } = value as { on?: unknown; who?: unknown };
      if (on === "enters-battlefield" && who === "you") wrong.add(card);
      for (const inner of Object.values(value)) visit(inner, card);
    };
    for (const def of BUILTIN_CARDS) visit(def, def.name);
    expect([...wrong]).toEqual([]);
  });
});
