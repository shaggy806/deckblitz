import { describe, expect, it } from "vitest";
import { B, cast, destroy, lands, ref, spawn, table, toHand, zone } from "./harness.js";

// BACKLOG's 2026-10-26 item (batch 208): the harness's `destroy()` settled
// without checking state-based actions when nothing else was pending, so an
// Aura stayed attached to a creature already in its graveyard.
describe("the test harness's destroy()", () => {
  it("puts an Aura whose creature it destroyed into its owner's graveyard (rule 704.5m)", () => {
    const { game } = table();
    lands(game, "Swamp", 2);
    const bear = spawn(game, "Grizzly Bears");
    spawn(game, "Hill Giant", B);
    const chime = toHand(game, "Chime of Night");
    cast(game, chime, { targets: [ref(bear)] });
    expect(zone(game, chime)).toBe("battlefield");
    destroy(game, bear);
    expect(zone(game, bear)).toBe("graveyard");
    expect(zone(game, chime)).toBe("graveyard");
  });
});
