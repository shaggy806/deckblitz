import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Tember City",
  colors: [],
  types: ["plane"],
  subtypes: ["Kinshala"],
  text: "Whenever a player taps a land for mana, Tember City deals 1 damage to that player.\nWhenever chaos ensues, each other player sacrifices a nonland permanent of their choice.",
  triggered: [
    {
      trigger: { on: "tapped-for-mana", who: "any", filter: { type: "land" } },
      targets: [],
      effect: { kind: "damage", amount: 1, who: "trigger-player" },
      resolve: null,
      text: "Whenever a player taps a land for mana, Tember City deals 1 damage to that player.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "sacrifice", who: "each-opponent", filter: { notTypes: ["land"] }, count: 1 },
      resolve: null,
      text: "Whenever chaos ensues, each other player sacrifices a nonland permanent of their choice.",
    },
  ],
});
