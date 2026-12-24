/**
 * What a read of the whole code found on 2026-12-23 about a game's seats: what
 * the log is told of a permanent that enters under a player who doesn't own it.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, cast, controller, lands, named, pickFromZone, ref, spawn, table, toGraveyard, toHand, toLibrary } from "./harness.js";

describe("an entry says whose control it is under, where that isn't its owner's (rule 110.2)", () => {
  /** What each announced entry of `id` said. */
  const under = (game: Game, id: ObjectId): (PlayerId | undefined)[] =>
    game.eventsOfType("permanent-entered-battlefield").filter((e) => e.object === id).map((e) => e.under);

  it("a card reanimated from an opponent's graveyard, and not one from your own", () => {
    const { game } = table();
    lands(game, "Swamp", 9);
    const theirs = toGraveyard(game, "Grizzly Bears", B);
    const yours = toGraveyard(game, "Hill Giant", A);
    cast(game, toHand(game, "Rise of the Dark Realms"));
    expect(controller(game, theirs)).toBe(A);
    // Taken from nobody, so this is all the log has to say it by.
    expect(game.eventsOfType("control-changed")).toEqual([]);
    expect(under(game, theirs)).toEqual([A]);
    expect(under(game, yours)).toEqual([undefined]);
  });

  it("an opponent's card you cast", () => {
    const { game, a } = table();
    lands(game, "Island", 1);
    lands(game, "Swamp", 1);
    lands(game, "Wastes", 2);
    const bears = toLibrary(game, "Grizzly Bears", B);
    pickFromZone(a, bears);
    cast(game, toHand(game, "Siphon Insight"), { targets: [ref(B)] });
    cast(game, bears, { via: "impulse" });
    expect(under(game, bears)).toEqual([A]);
  });

  it("a token an opponent creates that enters under you instead (Gather Specimens), and not one of theirs", () => {
    const { game } = table();
    lands(game, "Island", 6);
    cast(game, toHand(game, "Gather Specimens"));
    game.debugApplyEffect(B, { kind: "create-token", token: "Soldier Token", count: 1 });
    game.debugApplyEffect(B, { kind: "create-token", token: "Treasure Token", count: 1 });
    expect(under(game, named(game, "Soldier Token")[0])).toEqual([A]);
    expect(under(game, named(game, "Treasure Token")[0])).toEqual([undefined]);
  });

  it("nobody's, for a stolen creature returned under its owner's (Momentary Blink), and yours under yours (Cloudshift)", () => {
    for (const [blink, player] of [["Momentary Blink", B], ["Cloudshift", A]] as const) {
      const { game } = table();
      lands(game, "Plains", 2);
      const bears = spawn(game, "Grizzly Bears", B);
      game.debugApplyEffect(A, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(bears)]);
      cast(game, toHand(game, blink), { targets: [ref(bears)] });
      expect(controller(game, bears), blink).toBe(player);
      expect(under(game, bears), blink).toEqual([player === A ? A : undefined]);
    }
  });
});
