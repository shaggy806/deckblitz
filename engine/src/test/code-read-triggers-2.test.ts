/**
 * The second lane on triggers of the code read of 2026-12-23: doublers the
 * bots didn't see, what a fired trigger walks, the order triggers are placed
 * in, and mass effects that read their source's choice.
 */
import { describe, expect, it } from "vitest";

import { entranceRow } from "../bot/entrance-table.js";
import { createDefaultRegistry } from "../cards.js";
import { defineCard } from "../cards/define.js";
import { readDeck } from "../deck-reading.js";
import { A, cast, lands, life, settle, spawn, table, toHand } from "./harness.js";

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

describe("a doubler that leaves with what triggered (rule 603.10a)", () => {
  it("Teysa Karlov dying in a wrath doubles a batched ability that hears only the others leave", () => {
    const { game } = table({ ownRegistry: true });
    game.registry.register(
      defineCard({
        name: "Bear Warden",
        manaCost: "{2}",
        types: ["enchantment"],
        text: "Whenever one or more Bears leave the battlefield, you gain 1 life.",
        triggered: [
          {
            trigger: { on: "leaves-battlefield", who: "any", batched: true, filter: { subtype: "Bear" } },
            targets: [],
            effect: { kind: "gain-life", amount: 1 }, resolve: null,
            text: "Whenever one or more Bears leave the battlefield, you gain 1 life.",
          },
        ],
      }),
    );
    for (const name of ["Bear Warden", "Teysa Karlov", "Grizzly Bears", "Grizzly Bears"]) spawn(game, name);
    lands(game, "Plains", 4);
    const before = life(game);
    cast(game, toHand(game, "Day of Judgment"));
    settle(game);
    expect(life(game) - before).toBe(2);
  });
});
