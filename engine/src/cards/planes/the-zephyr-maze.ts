import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "The Zephyr Maze",
  colors: [],
  types: ["plane"],
  subtypes: ["Kyneth"],
  text: "Creatures with flying get +2/+0.\nCreatures without flying get -2/-0.\nWhenever chaos ensues, target creature gains flying until end of turn.",
  static: [
    { affects: { scope: "all-creatures", withKeyword: "flying" }, grantPt: [2, 0], text: "Creatures with flying get +2/+0." },
    { affects: { scope: "all-creatures", withoutKeyword: "flying" }, grantPt: [-2, 0], text: "Creatures without flying get -2/-0." },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "grant-keyword", target: 0, keyword: "flying", duration: "end-of-turn" },
      resolve: null,
      text: "Whenever chaos ensues, target creature gains flying until end of turn.",
    },
  ],
});
