import { addManaAbility } from "../helpers.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Truga Jungle",
  colors: [],
  types: ["plane"],
  subtypes: ["Ergamon"],
  text: "All lands have \"{T}: Add one mana of any color.\"\nWhenever chaos ensues, reveal the top three cards of your library. Put all land cards revealed this way into your hand and the rest on the bottom of your library in any order.",
  static: [
    {
      affects: { scope: "filter", filter: { type: "land" } },
      grantsActivated: [addManaAbility({ mana: "any-color", text: "{T}: Add one mana of any color." })],
      text: "All lands have \"{T}: Add one mana of any color.\"",
    },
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
        filter: { type: "land" },
        destination: "hand",
        leftover: "bottom-any-order",
      },
      resolve: null,
      text: "Whenever chaos ensues, reveal the top three cards of your library. Put all land cards revealed this way into your hand and the rest on the bottom of your library in any order.",
    },
  ],
});
