import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. "Players skip their untap steps" is Stasis's static, read off the
// command zone by `staticSkipsStep` (rule 901.7).

export default defineCard({
  name: "The Eon Fog",
  colors: [],
  types: ["plane"],
  subtypes: ["Equilor"],
  text: "Players skip their untap steps.\nWhenever chaos ensues, untap all permanents you control.",
  static: [{ affects: { scope: "self" }, skipsSteps: { who: "each-player", steps: ["untap"] }, text: "Players skip their untap steps." }],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "untap-all", filter: { controlledBy: "you" } },
      resolve: null,
      text: "Whenever chaos ensues, untap all permanents you control.",
    },
  ],
});
