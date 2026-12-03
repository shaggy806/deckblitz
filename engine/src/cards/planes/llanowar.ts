import { addManaAbility } from "../helpers.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Llanowar",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: "All creatures have \"{T}: Add {G}{G}.\"\nWhenever chaos ensues, untap all creatures you control.",
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature" } },
      grantsActivated: [addManaAbility({ mana: "G", amount: 2, text: "{T}: Add {G}{G}." })],
      text: "All creatures have \"{T}: Add {G}{G}.\"",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "untap-all", filter: { type: "creature", controlledBy: "you" } },
      resolve: null,
      text: "Whenever chaos ensues, untap all creatures you control.",
    },
  ],
});
