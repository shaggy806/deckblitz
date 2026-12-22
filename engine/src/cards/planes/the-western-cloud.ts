import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. "They" are the three Treasures just made, each its own source, all the
// damage dealt at once: three damage to every creature and planeswalker, less
// what the plane prevents for the planar controller's own.

const PREVENT_TEXT = "Prevent all damage that would be dealt to creatures and planeswalkers you control.";
const CHAOS_TEXT =
  "Whenever chaos ensues, create three tapped Treasure tokens. They each deal 1 damage to each creature and each planeswalker.";

export default defineCard({
  name: "The Western Cloud",
  colors: [],
  types: ["plane"],
  subtypes: ["Gobakhan"],
  text: `${PREVENT_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: {
        event: "would-deal-damage",
        instead: { prevent: true },
        toFilter: { typesAnyOf: ["creature", "planeswalker"], controlledBy: "you" },
      },
      text: PREVENT_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "create-token", token: "Treasure Token", count: 3, tapped: true },
          {
            kind: "each-deals-damage",
            filter: { thisWay: "created" },
            amount: 1,
            to: { each: { typesAnyOf: ["creature", "planeswalker"] } },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
