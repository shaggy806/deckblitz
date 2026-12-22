import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Coat of Arms' first line, every player's creatures counted for every
// player's. A creature of every type shares one with any creature that has one.

const SHARE_TEXT =
  "Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it. (For example, if two Elemental Shamans and an Elemental Spirit are on the battlefield, each gets +2/+2.)";
const CHAOS_TEXT = "Whenever chaos ensues, target creature gains all creature types until end of turn.";

export default defineCard({
  name: "Velis Vel",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: `${SHARE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "all-creatures" },
      grantPtPerCount: {
        filter: { type: "creature" },
        sharesCreatureTypeWithAffected: true,
        relativeToAffected: true,
        excludeSelf: true,
        pt: [1, 1],
      },
      text: SHARE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "become", target: 0, addSubtypes: ["(every creature type)"], duration: "end-of-turn" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
