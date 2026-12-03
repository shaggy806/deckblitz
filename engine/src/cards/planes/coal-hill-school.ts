import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const HISTORIC = { anyOf: [{ type: "artifact" }, { supertype: "legendary" }, { subtype: "Saga" }] } as const;

export default defineCard({
  name: "Coal Hill School",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: "Whenever a player casts a historic spell, that player draws a card. (Artifacts, legendaries, and Sagas are historic.)\nWhenever chaos ensues, return target historic card from your graveyard to your hand.",
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any", filter: HISTORIC },
      targets: [],
      effect: { kind: "draw", amount: 1, who: "trigger-controller" },
      resolve: null,
      text: "Whenever a player casts a historic spell, that player draws a card.",
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: HISTORIC }],
      effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
      resolve: null,
      text: "Whenever chaos ensues, return target historic card from your graveyard to your hand.",
    },
  ],
});
