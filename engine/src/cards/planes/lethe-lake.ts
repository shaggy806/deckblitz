import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Lethe Lake",
  colors: [],
  types: ["plane"],
  subtypes: ["Arkhos"],
  text: "At the beginning of your upkeep, mill ten cards.\nWhenever chaos ensues, target player mills ten cards.",
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "mill", target: "you", amount: 10 },
      resolve: null,
      text: "At the beginning of your upkeep, mill ten cards.",
    },
    {
      trigger: CHAOS,
      targets: ["player"],
      effect: { kind: "mill", target: 0, amount: 10 },
      resolve: null,
      text: "Whenever chaos ensues, target player mills ten cards.",
    },
  ],
});
