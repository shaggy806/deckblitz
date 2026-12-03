import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Panopticon",
  colors: [],
  types: ["plane"],
  subtypes: ["Mirrodin"],
  text: "When you planeswalk to Panopticon, draw a card.\nAt the beginning of your draw step, draw an additional card.\nWhenever chaos ensues, draw a card.",
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text: "When you planeswalk to Panopticon, draw a card.",
    },
    {
      trigger: { on: "step-begins", step: "draw", who: "you" },
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text: "At the beginning of your draw step, draw an additional card.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text: "Whenever chaos ensues, draw a card.",
    },
  ],
});
