import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Fields of Summer",
  colors: [],
  types: ["plane"],
  subtypes: ["Moag"],
  text: "Whenever a player casts a spell, that player may gain 2 life.\nWhenever chaos ensues, you may gain 10 life.",
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any" },
      targets: [],
      // "That player may": the caster's choice and gain (`each-player-may`'s effect is theirs).
      effect: { kind: "each-player-may", who: "trigger-controller", prompt: "Gain 2 life?", effect: { kind: "gain-life", amount: 2 } },
      resolve: null,
      text: "Whenever a player casts a spell, that player may gain 2 life.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "may", prompt: "Gain 10 life?", effect: { kind: "gain-life", amount: 10 } },
      resolve: null,
      text: "Whenever chaos ensues, you may gain 10 life.",
    },
  ],
});
