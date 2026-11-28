import { defineCard } from "../define.js";

// Petals of Insight's shape: the look is a choose-from-zone with nothing to
// pick (max 0), so the two cards are seen before the "you may"; the may's
// cost is the {2}{G}{G} and this enchantment itself (Three Dog's
// `costSacrifice`, `isSource`), offered only while both can be paid (rule
// 118.3), so with it gone "if you don't" applies. Either way the other card
// stays on top.

const TEXT =
  "At the beginning of your upkeep, look at the top two cards of your library. You may sacrifice this enchantment and pay {2}{G}{G}. If you do, put one of those cards into your hand. If you don't, put one of those cards on the bottom of your library.";

export default defineCard({
  name: "Preferred Selection",
  manaCost: "{2}{G}{G}",
  colors: ["G"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "look-and-choose", zone: "library", count: 2, min: 0, max: 0, destination: "hand", leftover: "stay" },
          {
            kind: "may",
            prompt: "Sacrifice Preferred Selection and pay {2}{G}{G} to put one of those cards into your hand?",
            cost: "{2}{G}{G}",
            costSacrifice: { filter: { isSource: true } },
            effect: { kind: "look-and-choose", zone: "library", count: 2, min: 1, max: 1, destination: "hand", leftover: "stay" },
            else: {
              kind: "look-and-choose",
              zone: "library",
              count: 2,
              min: 1,
              max: 1,
              destination: "library-bottom",
              leftover: "stay",
            },
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
