import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Teferi's Puzzle Box's trade of hands, at the end of your own turn. The
// revealed cards' chaos abilities go on the stack once this has finished, their
// sources back in the planar deck (rule 311.7); a phenomenon has none.

const END_TEXT =
  "At the beginning of your end step, put the cards in your hand on the bottom of your library in any order, then draw that many cards.";
const CHAOS_TEXT =
  "Whenever chaos ensues, reveal the top three cards of your planar deck. Each of the revealed cards' chaos abilities triggers. Then put the revealed cards on the bottom of your planar deck in any order.";

export default defineCard({
  name: "Pools of Becoming",
  colors: [],
  types: ["plane"],
  subtypes: ["Bolas's Meditation Realm"],
  text: `${END_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "look-and-choose",
            zone: "hand",
            min: { cardsInHand: "you" },
            max: { cardsInHand: "you" },
            destination: "library-bottom",
            leftover: "stay",
          },
          { kind: "draw", amount: { thisWay: "put-on-bottom", who: "you" } },
        ],
      },
      resolve: null,
      text: END_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "reveal-planar-deck", reveal: 3, then: "chaos-ensues" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
