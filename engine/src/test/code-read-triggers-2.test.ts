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
import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, activate, cast, controller, counters, keywords, lands, life, pt, settle, spawn, table, toHand, types, zone } from "./harness.js";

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

describe("a mass effect's filter reads its source's choice", () => {
  const CHOSEN = { type: "creature", ofChosenType: true } as const;
  const ALWAYS = "end-of-turn" as const;

  it("untaps all creatures of the chosen type", () => {
    const { game } = table({ ownRegistry: true });
    const text = "{T}: Untap all creatures of the chosen type.";
    game.registry.register(
      defineCard({
        name: "Kindred Reveille",
        manaCost: "{3}",
        types: ["artifact"],
        text,
        activated: [{ cost: { mana: null, tap: true }, targets: [], effect: { kind: "untap-all", filter: CHOSEN }, resolve: null, text }],
      }),
    );
    const horn = spawn(game, "Kindred Reveille");
    game.state.objects[horn].chosenCreatureType = "Bear";
    const bear = spawn(game, "Grizzly Bears", A, { tapped: true });
    const elf = spawn(game, "Llanowar Elves", A, { tapped: true });
    activate(game, horn);
    settle(game);
    expect([game.state.objects[bear].tapped, game.state.objects[elf].tapped]).toEqual([false, true]);
  });

  const cases: readonly { readonly effect: EffectSpec; readonly reached: (game: Game, id: ObjectId) => boolean; readonly before?: (game: Game, id: ObjectId) => void }[] = [
    { effect: { kind: "tap-all", filter: CHOSEN }, reached: (g, id) => g.state.objects[id].tapped },
    { effect: { kind: "phase-out", filter: CHOSEN }, reached: (g, id) => zone(g, id) === "phased-out" },
    { effect: { kind: "exile-all", filter: CHOSEN }, reached: (g, id) => zone(g, id) === "exile" },
    { effect: { kind: "destroy-all", filter: CHOSEN }, reached: (g, id) => zone(g, id) === "graveyard" },
    { effect: { kind: "modify-pt-all", filter: CHOSEN, power: 3, toughness: 3, duration: ALWAYS }, reached: (g, id) => pt(g, id).power > 3 },
    { effect: { kind: "double-pt-all", filter: CHOSEN, duration: ALWAYS }, reached: (g, id) => pt(g, id).power % 2 === 0 && pt(g, id).power > 0 && pt(g, id).toughness > 2 },
    { effect: { kind: "grant-keyword-all", filter: CHOSEN, keyword: "flying", duration: ALWAYS }, reached: (g, id) => keywords(g, id).has("flying") },
    { effect: { kind: "add-counter-all", filter: CHOSEN, counter: "+1/+1", amount: 1 }, reached: (g, id) => counters(g, id) === 1 },
    {
      effect: { kind: "double-counters-all", filter: CHOSEN, counterKind: "+1/+1" },
      before: (g, id) => void (g.state.objects[id].counters["+1/+1"] = 1),
      reached: (g, id) => counters(g, id) === 2,
    },
    { effect: { kind: "become", filter: CHOSEN, addTypes: ["artifact"], duration: ALWAYS } as EffectSpec, reached: (g, id) => types(g, id).includes("artifact") },
    { effect: { kind: "gain-control-all", filter: CHOSEN, untilEndOfTurn: false }, reached: (g, id) => controller(g, id) === A },
  ];
  for (const { effect, reached, before } of cases) {
    it(effect.kind, () => {
      const { game } = table();
      const source = spawn(game, "Adaptive Automaton");
      game.state.objects[source].chosenCreatureType = "Bear";
      const [bear, elf] = [spawn(game, "Grizzly Bears", B), spawn(game, "Llanowar Elves", B)];
      for (const id of [bear, elf]) before?.(game, id);
      game.debugApplyEffect(A, effect, [], { source });
      expect([reached(game, bear), reached(game, elf)]).toEqual([true, false]);
    });
  }
});
