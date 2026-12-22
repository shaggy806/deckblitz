import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Mana Flare's triggered mana ability (rule 605.1b), working from the
// command zone. The revealed plane's chaos ability goes on the stack once this
// has finished, though the card is back in the planar deck (311.7).

const LAND_TEXT = "Whenever a player taps a land for mana, that player adds one mana of any type that land produced.";
const CHAOS_TEXT =
  "Whenever chaos ensues, reveal cards from the top of your planar deck until you reveal a plane card. Chaos ensues on that plane. Then put all cards revealed this way on the bottom of your planar deck in any order.";

export default defineCard({
  name: "The Fertile Lands of Saulvinia",
  colors: [],
  types: ["plane"],
  subtypes: ["Antausia"],
  text: `${LAND_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "tapped-for-mana", who: "any", filter: { type: "land" } },
      targets: [],
      effect: { kind: "add-mana", mana: "produced", amount: 1 },
      resolve: null,
      text: LAND_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "reveal-planar-deck", reveal: { untilPlanes: 1 }, then: "chaos-ensues" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
