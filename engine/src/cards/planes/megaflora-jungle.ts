import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Megaflora Jungle",
  colors: [],
  types: ["plane"],
  subtypes: ["Gargantikar"],
  text: "Each creature with mana value 2 or less gets +2/+2.\nWhenever chaos ensues, create a 1/1 green Insect creature token with flying named Butterfly.",
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", manaValue: { op: "lte", n: 2 } } },
      grantPt: [2, 2],
      text: "Each creature with mana value 2 or less gets +2/+2.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "Butterfly Token", count: 1 },
      resolve: null,
      text: "Whenever chaos ensues, create a 1/1 green Insect creature token with flying named Butterfly.",
    },
  ],
});
