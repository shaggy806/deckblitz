/**
 * `cards-shuffled-into-library` (what `thisWay: "shuffled-into-library"`
 * reads) is logged for an immediate shuffle into a library too, not only
 * `shuffle-graveyard-into-library`'s and `shuffle-into-library`'s: a spell
 * that shuffles itself in as it resolves (Beacon of Creation, rule 701.24a).
 */
import { describe, expect, it } from "vitest";

import { A, cast, lands, table, toHand, zone } from "./harness.js";

describe("an immediate shuffle into a library is logged", () => {
  it("Beacon of Creation shuffled into its owner's library as it resolves", () => {
    const { game } = table();
    lands(game, "Forest", 4);
    const beacon = toHand(game, "Beacon of Creation");
    const since = game.state.eventLog.length;
    cast(game, beacon);
    expect(zone(game, beacon)).toBe("library");
    const logged = game.state.eventLog.slice(since).filter((e) => e.type === "cards-shuffled-into-library");
    expect(logged).toEqual([expect.objectContaining({ player: A, objects: [beacon] })]);
  });
});
