/**
 * A merged permanent put into exile or a library puts every card it was
 * there (rule 730.3c), and each is put there: the zone's arrival event names
 * them all, as the graveyard's does (`merged-graveyard-arrivals.test.ts`), so
 * "whenever one or more cards are put into exile / a library" sees each.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, cast, lands, pickModes, ref, spawn, table, toHand } from "./harness.js";

/** Alice's Glowstone Recluse mutated on top of her Grizzly Bears. */
function merged(): ReturnType<typeof table> & { bears: ObjectId } {
  const t = table();
  const bears = spawn(t.game, "Grizzly Bears");
  lands(t.game, "Forest", 4);
  pickModes(t.a, 0);
  cast(t.game, toHand(t.game, "Glowstone Recluse"), { overload: true, targets: [ref(bears)] });
  return { ...t, bears };
}

const arrivedNames = (game: Game, type: "cards-put-into-exile" | "cards-put-into-library"): string[] =>
  game.state.eventLog
    .flatMap((e) => (e.type === type ? e.arrivals.map((a) => game.state.objects[a.object].cardName) : []))
    .sort();

describe("a merged permanent put into exile or a library", () => {
  it("names every card it was in the exile arrival (rule 730.3c)", () => {
    const { game, bears } = merged();
    lands(game, "Plains", 1);
    game.state.eventLog.length = 0;
    cast(game, toHand(game, "Swords to Plowshares"), { targets: [ref(bears)] });
    expect(arrivedNames(game, "cards-put-into-exile")).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
  });

  it("names every card it was in the library arrival (rule 730.3c)", () => {
    const { game, bears } = merged();
    lands(game, "Mountain", 3);
    game.state.eventLog.length = 0;
    cast(game, toHand(game, "Chaos Warp"), { targets: [ref(bears)] });
    expect(arrivedNames(game, "cards-put-into-library")).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
    expect(game.state.zones.perPlayer[A].library.length).toBeGreaterThan(0);
  });
});
