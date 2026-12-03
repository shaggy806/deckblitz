import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Gavony",
  colors: [],
  types: ["plane"],
  subtypes: ["Innistrad"],
  text: "All creatures have vigilance.\nWhenever chaos ensues, creatures you control gain indestructible until end of turn.",
  static: [{ affects: { scope: "filter", filter: { type: "creature" } }, grantKeywords: ["vigilance"], text: "All creatures have vigilance." }],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-keyword-all",
        filter: { type: "creature", controlledBy: "you" },
        keyword: "indestructible",
        duration: "end-of-turn",
      },
      resolve: null,
      text: "Whenever chaos ensues, creatures you control gain indestructible until end of turn.",
    },
  ],
});
