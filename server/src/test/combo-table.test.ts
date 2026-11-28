import { describe, expect, it } from "vitest";
import { deckCombos } from "engine/local";
import { comboTable, provideComboTable } from "../combo-table.js";
import { provideComboTableFromDisk } from "../combo-table-file.js";

// Spellbook's combos for any deck (`combo-table.ts`): what a bot handed an
// imported deck's seat reads its combos from.
describe("the combo table", () => {
  it("is read from the engine's data the first time it's asked for", () => {
    provideComboTableFromDisk();
    const table = comboTable();
    expect(table).not.toBeNull();
    expect(table!.combos.length).toBeGreaterThan(50_000);
    // A deck no bot is dealt: Kiki-Jiki and Pestermite.
    const combos = deckCombos(table!, ["Kiki-Jiki, Mirror Breaker", "Pestermite", "Mountain"]);
    expect(combos.some((c) => c.cards.map((card) => card.name).sort().join("+") === "Kiki-Jiki, Mirror Breaker+Pestermite")).toBe(true);
  });

  it("answers null until a fetched table is handed over", () => {
    let asked = 0;
    provideComboTable(() => {
      asked += 1;
      return null;
    });
    expect(comboTable()).toBeNull();
    provideComboTable({ names: ["Pestermite"], combos: [] });
    expect(comboTable()?.names).toEqual(["Pestermite"]);
    expect(asked).toBe(1);
  });
});
