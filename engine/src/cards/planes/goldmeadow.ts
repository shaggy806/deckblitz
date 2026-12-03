import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Goldmeadow",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: "Whenever a land enters, that land's controller creates three 0/1 white Goat creature tokens.\nWhenever chaos ensues, create a 0/1 white Goat creature token.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "any", filter: { type: "land" } },
      targets: [],
      effect: { kind: "create-token", token: "Goat Token", count: 3, who: "trigger-controller" },
      resolve: null,
      text: "Whenever a land enters, that land's controller creates three 0/1 white Goat creature tokens.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Goat Token", count: 1 },
      resolve: null,
      text: "Whenever chaos ensues, create a 0/1 white Goat creature token.",
    },
  ],
});
