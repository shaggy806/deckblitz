import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "The Great Forest",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: "Each creature assigns combat damage equal to its toughness rather than its power.\nWhenever chaos ensues, creatures you control get +0/+2 and gain trample until end of turn.",
  static: [
    {
      affects: { scope: "all-creatures" },
      combatDamageByToughness: "always",
      text: "Each creature assigns combat damage equal to its toughness rather than its power.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt-all", filter: { type: "creature", controlledBy: "you" }, power: 0, toughness: 2, duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: { type: "creature", controlledBy: "you" }, keyword: "trample", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: "Whenever chaos ensues, creatures you control get +0/+2 and gain trample until end of turn.",
    },
  ],
});
