import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. The pressure counters are on the plane that was turned face down
// (rule 901.7a), read as it was then (608.2h); turned up again, it's a new
// one with none. "This game" outlasts the plane: the shield is on whatever
// you control as any Mount Keralia deals its damage, later ones included.

const END_TEXT = "At the beginning of your end step, put a pressure counter on Mount Keralia.";
const AWAY_TEXT =
  "When you planeswalk away from Mount Keralia, it deals damage equal to the number of pressure counters on it to each creature and each planeswalker.";
const CHAOS_TEXT =
  "Whenever chaos ensues, prevent all damage that planes named Mount Keralia would deal this game to permanents you control.";

export default defineCard({
  name: "Mount Keralia",
  colors: [],
  types: ["plane"],
  subtypes: ["Regatha"],
  text: `${END_TEXT}\n${AWAY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [],
      effect: { kind: "add-counter", target: "source", counter: "pressure", amount: 1 },
      resolve: null,
      text: END_TEXT,
    },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "damage-all",
        filter: { typesAnyOf: ["creature", "planeswalker"] },
        amount: { countersOn: "source", counter: "pressure" },
      },
      resolve: null,
      text: AWAY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "replacement-effect",
        duration: "permanent",
        replacement: {
          event: "would-deal-damage",
          source: { type: "plane", name: "Mount Keralia" },
          toFilter: { controlledBy: "you" },
          instead: { prevent: true },
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
