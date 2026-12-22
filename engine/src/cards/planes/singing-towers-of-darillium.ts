import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. A card foretold through this keeps its foretell cost after the game
// planeswalks away (as Dream Devourer's).

const FORETELL_TEXT =
  "Each nonland card in your hand without foretell has foretell. Its foretell cost is equal to its mana cost reduced by {2}. (During your turn, you may pay {2} and exile it from your hand face down. Cast it on a later turn for its foretell cost.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, you may cast a foretold card you own from exile without paying its mana cost this turn.";

export default defineCard({
  name: "Singing Towers of Darillium",
  colors: [],
  types: ["plane"],
  subtypes: ["Darillium"],
  text: `${FORETELL_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToHand: { filter: { notTypes: ["land"] }, keywordValues: [{ keyword: "foretell", cost: { manaCostLess: 2 } }] },
      text: FORETELL_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "player-effect",
        duration: "end-of-turn",
        mayPlay: { from: "exile", filter: { ownedBy: "you", foretold: true }, free: true, upTo: 1 },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
