import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Sokenzan",
  colors: [],
  types: ["plane"],
  subtypes: ["Kamigawa"],
  text: "All creatures get +1/+1 and have haste.\nWhenever chaos ensues, untap all creatures that attacked this turn. If it's a main phase, there is an additional combat phase after this phase, followed by an additional main phase.",
  static: [
    { affects: { scope: "all-creatures" }, grantPt: [1, 1], grantKeywords: ["haste"], text: "All creatures get +1/+1 and have haste." },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "untap-all", filter: { type: "creature", attackedThisTurn: true } },
          {
            kind: "conditional",
            condition: { kind: "turn-structure", steps: ["precombat-main", "postcombat-main"] },
            then: { kind: "additional-combat" },
          },
        ],
      },
      resolve: null,
      text: "Whenever chaos ensues, untap all creatures that attacked this turn. If it's a main phase, there is an additional combat phase after this phase, followed by an additional main phase.",
    },
  ],
});
