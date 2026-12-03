import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Nephalia",
  colors: [],
  types: ["plane"],
  subtypes: ["Innistrad"],
  text: "At the beginning of your end step, mill seven cards. Then return a card at random from your graveyard to your hand.\nWhenever chaos ensues, return target card from your graveyard to your hand.",
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "mill", target: "you", amount: 7 },
          { kind: "choose-random-card", zone: "graveyard", then: { kind: "return-to-hand", target: 0, from: "graveyard" } },
        ],
      },
      resolve: null,
      text: "At the beginning of your end step, mill seven cards. Then return a card at random from your graveyard to your hand.",
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you" }],
      effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
      resolve: null,
      text: "Whenever chaos ensues, return target card from your graveyard to your hand.",
    },
  ],
});
