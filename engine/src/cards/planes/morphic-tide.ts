import { defineCard } from "../define.js";

// OPCA. Warp World's, planeswalkers among the first cards put down.

const TEXT =
  "When you encounter Morphic Tide, each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, land, and planeswalker cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library in any order.";

export default defineCard({
  name: "Morphic Tide",
  colors: [],
  types: ["phenomenon"],
  text: `${TEXT} (Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "shuffle-graveyard-into-library",
        target: "each-player",
        zones: ["permanents"],
        revealThatMany: {
          onto: [{ typesAnyOf: ["artifact", "creature", "land", "planeswalker"] }, { type: "enchantment" }],
          rest: "bottom",
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
