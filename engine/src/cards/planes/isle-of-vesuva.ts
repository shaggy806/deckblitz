import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Isle of Vesuva",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: "Whenever a nontoken creature enters, its controller creates a token that's a copy of that creature.\nWhenever chaos ensues, destroy target creature and all other creatures with the same name as that creature.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "any", filter: { type: "creature", token: false } },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "trigger-controller",
        effect: { kind: "create-token-copy", of: "trigger-object", count: 1, who: "that-player" },
      },
      resolve: null,
      text: "Whenever a nontoken creature enters, its controller creates a token that's a copy of that creature.",
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "destroy-all", filter: { type: "creature", sameNameWith: 0 } },
      resolve: null,
      text: "Whenever chaos ensues, destroy target creature and all other creatures with the same name as that creature.",
    },
  ],
});
