/**
 * Rage Extractor: "Whenever you cast a spell with {P} in its mana cost" — the
 * `phyrexianManaInCost` filter clause (rule 107.4f), read from the spell's mana
 * cost whatever the symbol's colour and however it was paid (its ruling).
 */
import { describe, expect, it } from "vitest";

import { A, B, cast, lands, life, ref, spawn, table, toHand, watchTargets } from "./harness.js";
import { matchesFilter } from "../filter.js";
import type { ObjectId } from "../primitives.js";

describe("Rage Extractor", () => {
  it("deals the mana value of a spell with a Phyrexian symbol, paid with mana", () => {
    const { game, a } = table();
    spawn(game, "Rage Extractor");
    lands(game, "Mountain", 1);
    watchTargets(a, () => [B]);
    cast(game, toHand(game, "Gut Shot"), { targets: [ref(B)] });
    // Gut Shot's 1 and the trigger's 1 (its mana value).
    expect(life(game, B)).toBe(18);
  });

  it("a Phyrexian symbol of another colour counts too (the ruling)", () => {
    const { game } = table();
    const extractor = spawn(game, "Rage Extractor");
    const growth = toHand(game, "Mutagenic Growth");
    const kitchen = toHand(game, "Kitchen Finks");
    const bolt = toHand(game, "Lightning Bolt");
    const filter = { phyrexianManaInCost: true };
    const read = (id: ObjectId) => matchesFilter(game.state, game.registry, id, filter, { you: A, source: extractor });
    expect(read(growth)).toBe(true);
    // A hybrid symbol that isn't Phyrexian doesn't, nor a plain one.
    expect(read(kitchen)).toBe(false);
    expect(read(bolt)).toBe(false);
    expect(matchesFilter(game.state, game.registry, bolt, { phyrexianManaInCost: false }, { you: A })).toBe(true);
  });

  it("a spell with none doesn't trigger it", () => {
    const { game } = table();
    spawn(game, "Rage Extractor");
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(B)] });
    expect(life(game, B)).toBe(17);
  });
});
