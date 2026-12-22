import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Naar Isle's shape: the exposure counters sit on the plane in the
// command zone and go as it's turned face down (rule 901.7a).

const UPKEEP_TEXT =
  "Byzantium Radiation — At the beginning of your upkeep, put an exposure counter on Aplan Mortarium. Then you lose life equal to the number of exposure counters on it.";
const CHAOS_TEXT =
  'Whenever chaos ensues, create two 2/2 black Alien Angel artifact creature tokens with first strike, vigilance, and "Whenever an opponent casts a creature spell, this token isn\'t a creature until end of turn."';

export default defineCard({
  name: "Aplan Mortarium",
  colors: [],
  types: ["plane"],
  subtypes: ["Alfava Metraxis"],
  text: `${UPKEEP_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: "source", counter: "exposure", amount: 1 },
          { kind: "lose-life", amount: { countersOn: "source", counter: "exposure" }, who: "you" },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Alien Angel Token", count: 2 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
