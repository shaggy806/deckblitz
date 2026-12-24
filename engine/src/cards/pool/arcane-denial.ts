import { defineCard } from "../define.js";

/**
 * Both compensation clauses are delayed triggered abilities (rule 603.7), and
 * the first is controlled by *the countered spell's controller* rather than by
 * this spell's — see the `delayed-trigger` effect's `controller`.
 *
 * "May draw **up to** two cards" is one question of two, one or none: "they
 * choose the number before drawing any cards" (its ruling).
 */
export default defineCard({
  name: "Arcane Denial",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["instant"],
  text:
    "Counter target spell. Its controller may draw up to two cards at the beginning of the next turn's upkeep.\n" +
    "You draw a card at the beginning of the next turn's upkeep.",
  targets: ["spell"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "counter", target: 0 },
      {
        kind: "delayed-trigger",
        at: { step: "upkeep", which: "next-turn" },
        controller: { controllerOf: 0 },
        effect: {
          kind: "modal",
          minModes: 0,
          maxModes: 1,
          modes: [
            { text: "Draw two cards.", effect: { kind: "draw", amount: 2 } },
            { text: "Draw one card.", effect: { kind: "draw", amount: 1 } },
          ],
        },
        text: "Draw up to two cards (Arcane Denial).",
      },
      {
        kind: "delayed-trigger",
        at: { step: "upkeep", which: "next-turn" },
        effect: { kind: "draw", amount: 1 },
        text: "Draw a card (Arcane Denial).",
      },
    ],
  },
});
