import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Silent Arbiter's two limits, read off the command zone by
// `combat/limits.ts` (rule 901.7); the plane is the source of its damage.

export default defineCard({
  name: "Astral Arena",
  colors: [],
  types: ["plane"],
  subtypes: ["Kolbahan"],
  text: "No more than one creature can attack each combat.\nNo more than one creature can block each combat.\nWhenever chaos ensues, Astral Arena deals 2 damage to each creature.",
  static: [
    { affects: { scope: "self" }, attackLimit: { most: 1, covers: "all" }, text: "No more than one creature can attack each combat." },
    { affects: { scope: "self" }, blockLimit: { most: 1 }, text: "No more than one creature can block each combat." },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "damage-all", filter: { type: "creature" }, amount: 2 },
      resolve: null,
      text: "Whenever chaos ensues, Astral Arena deals 2 damage to each creature.",
    },
  ],
});
