import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Krosa",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: "All creatures get +2/+2.\nWhenever chaos ensues, you may add {W}{U}{B}{R}{G}.",
  static: [{ affects: { scope: "filter", filter: { type: "creature" } }, grantPt: [2, 2], text: "All creatures get +2/+2." }],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "may",
        prompt: "Add {W}{U}{B}{R}{G}?",
        effect: { kind: "add-mana", mana: { all: ["W", "U", "B", "R", "G"] }, amount: 1 },
      },
      resolve: null,
      text: "Whenever chaos ensues, you may add {W}{U}{B}{R}{G}.",
    },
  ],
});
