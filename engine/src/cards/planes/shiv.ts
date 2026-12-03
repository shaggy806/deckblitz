import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Shiv",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: "All creatures have \"{R}: This creature gets +1/+0 until end of turn.\"\nWhenever chaos ensues, create a 5/5 red Dragon creature token with flying.",
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature" } },
      grantsActivated: [
        {
          cost: { mana: "{R}", tap: false },
          targets: [],
          effect: { kind: "modify-pt", target: "source", power: 1, toughness: 0, duration: "end-of-turn" },
          resolve: null,
          text: "{R}: This creature gets +1/+0 until end of turn.",
        },
      ],
      text: "All creatures have \"{R}: This creature gets +1/+0 until end of turn.\"",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Dragon Token", count: 1 },
      resolve: null,
      text: "Whenever chaos ensues, create a 5/5 red Dragon creature token with flying.",
    },
  ],
});
