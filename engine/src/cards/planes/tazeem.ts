import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Tazeem",
  colors: [],
  types: ["plane"],
  subtypes: ["Zendikar"],
  text: "Creatures can't block.\nWhenever chaos ensues, draw a card for each land you control.",
  static: [{ affects: { scope: "filter", filter: { type: "creature" } }, restrictions: ["cant-block"], text: "Creatures can't block." }],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "draw", amount: { countOf: { type: "land", controlledBy: "you" } } },
      resolve: null,
      text: "Whenever chaos ensues, draw a card for each land you control.",
    },
  ],
});
