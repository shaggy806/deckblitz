import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. "Your upkeep" is the planar controller's (rule 901.6). Its flame
// counters sit on it in the command zone (rule 122.1, `Game.addCounter`) and
// go as it planeswalks away: turned up again, it's a new object (901.7a).

const UPKEEP_TEXT =
  "At the beginning of your upkeep, put a flame counter on Naar Isle, then Naar Isle deals damage to you equal to the number of flame counters on it.";
const CHAOS_TEXT = "Whenever chaos ensues, Naar Isle deals 3 damage to target player or planeswalker.";

export default defineCard({
  name: "Naar Isle",
  colors: [],
  types: ["plane"],
  subtypes: ["Wildfire"],
  text: `${UPKEEP_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: "source", counter: "flame", amount: 1 },
          { kind: "damage", amount: { countersOn: "source", counter: "flame" }, who: "you" },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["player-or-planeswalker"],
      effect: { kind: "damage", amount: 3, target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
