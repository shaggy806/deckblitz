import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Minamo",
  colors: [],
  types: ["plane"],
  subtypes: ["Kamigawa"],
  text: "Whenever a player casts a spell, that player may draw a card.\nWhenever chaos ensues, each player may return a blue card from their graveyard to their hand.",
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any" },
      targets: [],
      // "That player may": the caster's choice and draw.
      effect: { kind: "each-player-may", who: "trigger-controller", prompt: "Draw a card?", effect: { kind: "draw", amount: 1 } },
      resolve: null,
      text: "Whenever a player casts a spell, that player may draw a card.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        effect: {
          kind: "look-and-choose",
          player: "that-player",
          zone: "graveyard",
          filter: { colors: ["U"] },
          min: 0,
          max: 1,
          destination: "hand",
          leftover: "stay",
        },
      },
      resolve: null,
      text: "Whenever chaos ensues, each player may return a blue card from their graveyard to their hand.",
    },
  ],
});
