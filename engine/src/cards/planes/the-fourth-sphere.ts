import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "The Fourth Sphere",
  colors: [],
  types: ["plane"],
  subtypes: ["Phyrexia"],
  text: "At the beginning of your upkeep, sacrifice a nonblack creature.\nWhenever chaos ensues, create a 2/2 black Zombie creature token.",
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "sacrifice", who: "you", filter: { type: "creature", notColors: ["B"] }, count: 1 },
      resolve: null,
      text: "At the beginning of your upkeep, sacrifice a nonblack creature.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Zombie Token", count: 1 },
      resolve: null,
      text: "Whenever chaos ensues, create a 2/2 black Zombie creature token.",
    },
  ],
});
