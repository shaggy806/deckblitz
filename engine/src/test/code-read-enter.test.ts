/**
 * What a read of the whole code found on 2026-12-23 about how things enter,
 * trigger and leave: one rule asked in several places, and one of them
 * forgetting something.
 */
import { describe, expect, it } from "vitest";

import { A, B, cast, lands, quiet, ref, spawn, table, toHand, toLibrary, zone } from "./harness.js";

describe("cascade is for less than the spell's mana value as it is on the stack (rule 702.85a)", () => {
  it("an X spell's counts the X chosen (202.3e), countered in response to the cascade or not (Imoti)", () => {
    for (const countered of [false, true]) {
      const { game } = table();
      lands(game, "Wastes", 6);
      spawn(game, "Imoti, Celebrant of Bounty", A);
      // The Titan's mana value isn't less than 6; the Angel's 5 is.
      const angel = toLibrary(game, "Baneslayer Angel");
      const titan = toLibrary(game, "Primeval Titan");
      const one = toHand(game, "Endless One");
      cast(game, one, { x: 6, settle: false });
      if (countered) game.debugApplyEffect(B, { kind: "counter", target: 0 }, [ref(one)]);
      game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || quiet(s));
      expect(game.state.awaiting).toMatchObject({ kind: "cast-now", player: A, cards: [angel] });
      expect(zone(game, titan)).toBe("exile");
      expect(zone(game, one)).toBe(countered ? "graveyard" : "stack");
    }
  });

  it("a prototyped one's is the cost it was cast for (718.3b; Maelstrom Nexus)", () => {
    const { game } = table();
    lands(game, "Swamp", 3);
    spawn(game, "Maelstrom Nexus", A);
    const bears = toLibrary(game, "Grizzly Bears");
    toLibrary(game, "Hill Giant"); // 4 isn't less than {1}{B}{B}'s 3, though it is than {7}'s
    cast(game, toHand(game, "Phyrexian Fleshgorger"), { prototype: true, settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "cast-now" || quiet(s));
    expect(game.state.awaiting).toMatchObject({ kind: "cast-now", cards: [bears] });
  });
});
