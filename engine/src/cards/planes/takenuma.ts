import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Takenuma",
  colors: [],
  types: ["plane"],
  subtypes: ["Kamigawa"],
  text: "Whenever a creature leaves the battlefield, its controller draws a card.\nWhenever chaos ensues, return target creature you control to its owner's hand.",
  triggered: [
    {
      trigger: { on: "leaves-battlefield", who: "any", filter: { type: "creature" } },
      targets: [],
      effect: { kind: "draw", amount: 1, who: "trigger-controller" },
      resolve: null,
      text: "Whenever a creature leaves the battlefield, its controller draws a card.",
    },
    {
      trigger: CHAOS,
      targets: ["creature-you-control"],
      effect: { kind: "return-to-hand", target: 0 },
      resolve: null,
      text: "Whenever chaos ensues, return target creature you control to its owner's hand.",
    },
  ],
});
