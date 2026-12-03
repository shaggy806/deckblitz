import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Academy at Tolaria West",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: "At the beginning of your end step, if you have no cards in hand, draw seven cards.\nWhenever chaos ensues, discard your hand.",
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      condition: { kind: "hand-size", atMost: 0 },
      targets: [],
      effect: { kind: "draw", amount: 7 },
      resolve: null,
      text: "At the beginning of your end step, if you have no cards in hand, draw seven cards.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "discard-hand", who: "you" },
      resolve: null,
      text: "Whenever chaos ensues, discard your hand.",
    },
  ],
});
