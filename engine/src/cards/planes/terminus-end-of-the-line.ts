import { defineCard } from "../define.js";

// OUNK. "Their deck" is their library. A creature someone else owns goes to its
// owner's (rule 400.3). Miracle as Aminatou, Veil Piercer gives it: a land card
// has no mana cost, so its miracle cost can't be paid (rule 118.6).

const ARRIVE_TEXT =
  "When you planeswalk here, each player puts all creatures they control on the bottom of their deck in a random order.";
const MIRACLE_TEXT =
  "Each card in your hand has miracle. Its miracle cost is equal to its mana cost minus {4}. (You may cast a card for its miracle cost when you draw it if it's the first card you drew this turn.)";

export default defineCard({
  name: "Terminus, End of the Line",
  colors: [],
  types: ["plane"],
  subtypes: ["Atlanta"],
  text: `${ARRIVE_TEXT}\n${MIRACLE_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToHand: { filter: {}, keywordValues: [{ keyword: "miracle", cost: { manaCostLess: 4 } }] },
      text: MIRACLE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "put-on-libraries", what: { all: { type: "creature" } }, position: "bottom-random" },
      resolve: null,
      text: ARRIVE_TEXT,
    },
  ],
});
