/**
 * The second lane on triggers of the code read of 2026-12-23: doublers the
 * bots didn't see, what a fired trigger walks, the order triggers are placed
 * in, and mass effects that read their source's choice.
 */
import { describe, expect, it } from "vitest";

import { entranceRow } from "../bot/entrance-table.js";
import { createDefaultRegistry } from "../cards.js";
import { readDeck } from "../deck-reading.js";

const registry = createDefaultRegistry();

describe("the bots' readings know every card that doubles entry triggers", () => {
  const elves = ["Elvish Visionary", "Llanowar Elves"];

  it("Starfield Vocalist is one in the entrance table and in the deck reading", () => {
    expect(entranceRow(registry, "Starfield Vocalist")?.again).toEqual([{ filter: {}, share: 0.5, ability: true }]);
    const enters = readDeck(registry, ["Starfield Vocalist", ...elves]).themes.filter((t) => t.channel === "enters");
    expect(enters.flatMap((t) => t.payoffs.map((p) => p.card))).toContain("Starfield Vocalist");
  });

  it("so is Gandalf the White, who doubles for entering or leaving", () => {
    const enters = readDeck(registry, ["Gandalf the White", "Sol Ring"]).themes.filter((t) => t.channel === "enters");
    expect(enters.flatMap((t) => t.payoffs.map((p) => p.card))).toContain("Gandalf the White");
  });
});
