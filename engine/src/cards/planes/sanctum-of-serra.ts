import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Sanctum of Serra",
  colors: [],
  types: ["plane"],
  subtypes: ["Serra's Realm"],
  text: "When you planeswalk away from Sanctum of Serra, destroy all nonland permanents.\nWhenever chaos ensues, you may have your life total become 20.",
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: { kind: "destroy-all", filter: { notTypes: ["land"] } },
      resolve: null,
      text: "When you planeswalk away from Sanctum of Serra, destroy all nonland permanents.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "may",
        prompt: "Have your life total become 20?",
        effect: { kind: "set-life-total", who: "you", amount: 20 },
      },
      resolve: null,
      text: "Whenever chaos ensues, you may have your life total become 20.",
    },
  ],
});
