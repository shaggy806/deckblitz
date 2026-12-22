import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const ESCAPE_TEXT =
  "Each creature card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard. (You may cast cards from your graveyard for their escape cost.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, detain target creature an opponent controls. (Until your next turn, that creature can't attack or block and its activated abilities can't be activated.)";

export default defineCard({
  name: "Stormcage Containment Facility",
  colors: [],
  types: ["plane"],
  subtypes: ["Unknown Planet"],
  text: `${ESCAPE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToGraveyard: { filter: { type: "creature" }, escape: { cost: "mana-cost", exileCount: 3 } },
      text: ESCAPE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["creature-an-opponent-controls"],
      effect: { kind: "detain", target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
