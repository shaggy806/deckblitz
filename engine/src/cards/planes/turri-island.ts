import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Turri Island",
  colors: [],
  types: ["plane"],
  subtypes: ["Ir"],
  text: "Creature spells cost {2} less to cast.\nWhenever chaos ensues, reveal the top three cards of your library. Put all creature cards revealed this way into your hand and the rest into your graveyard.",
  static: [
    { affects: { scope: "self" }, costModification: { applies: { type: "creature" }, reduceGeneric: 2 }, text: "Creature spells cost {2} less to cast." },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "look-and-choose",
        zone: "library",
        count: 3,
        reveal: true,
        min: 3,
        max: 3,
        filter: { type: "creature" },
        destination: "hand",
        leftover: "graveyard",
      },
      resolve: null,
      text: "Whenever chaos ensues, reveal the top three cards of your library. Put all creature cards revealed this way into your hand and the rest into your graveyard.",
    },
  ],
});
