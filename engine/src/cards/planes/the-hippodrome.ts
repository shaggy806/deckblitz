import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "The Hippodrome",
  colors: [],
  types: ["plane"],
  subtypes: ["Segovia"],
  text: "All creatures get -5/-0.\nWhenever chaos ensues, you may destroy target creature if its power is 0 or less.",
  static: [{ affects: { scope: "filter", filter: { type: "creature" } }, grantPt: [-5, 0], text: "All creatures get -5/-0." }],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["creature"],
      // Any creature is a legal target; its power is read as the ability resolves.
      effect: {
        kind: "conditional",
        condition: { kind: "target", index: 0, filter: { power: { op: "lte", n: 0 } } },
        then: { kind: "may", prompt: "Destroy target creature?", effect: { kind: "destroy", target: 0 } },
      },
      resolve: null,
      text: "Whenever chaos ensues, you may destroy target creature if its power is 0 or less.",
    },
  ],
});
