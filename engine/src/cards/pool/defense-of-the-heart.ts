import { defineCard } from "../define.js";

// needed-cards P7 — the card the intervening-if work was built for: an
// `opponent-controls` `StaticCondition` and a triggered ability's `condition`
// (rule 603.4 — checked at your upkeep *and* again on resolution, so an
// opponent sacrificing a creature in response saves your enchantment). The
// search doesn't hang on the sacrifice: "If Defense of the Heart leaves the
// battlefield while its triggered ability is on the stack, the ability will
// still resolve as normal" (ruling 2023-09-01).
const TEXT =
  "At the beginning of your upkeep, if an opponent controls three or more creatures, " +
  "sacrifice this enchantment, search your library for up to two creature cards, " +
  "put those cards onto the battlefield, then shuffle.";

export default defineCard({
  name: "Defense of the Heart",
  manaCost: "{3}{G}",
  colors: ["G"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      condition: {
        kind: "opponent-controls",
        filter: { type: "creature" },
        atLeast: 3,
      },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "sacrifice-source" },
          { kind: "search-library", filter: { type: "creature" }, destination: "battlefield", min: 0, max: 2 },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
