import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Bloodhill Bastion",
  colors: [],
  types: ["plane"],
  subtypes: ["Equilor"],
  text: "Whenever a creature enters, it gains double strike and haste until end of turn.\nWhenever chaos ensues, exile target nontoken creature you control, then return it to the battlefield under your control.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "any", filter: { type: "creature" } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "grant-keyword", target: "trigger-object", keyword: "double-strike", duration: "end-of-turn" },
          { kind: "grant-keyword", target: "trigger-object", keyword: "haste", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: "Whenever a creature enters, it gains double strike and haste until end of turn.",
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", whose: "you", filter: { type: "creature", token: false } }],
      effect: { kind: "flicker", target: 0, underYourControl: true },
      resolve: null,
      text: "Whenever chaos ensues, exile target nontoken creature you control, then return it to the battlefield under your control.",
    },
  ],
});
