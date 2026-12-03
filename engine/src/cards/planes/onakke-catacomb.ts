import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. A colour-setting static (layer 5) and a keyword grant (layer 6) over
// every creature, read off the command zone (rule 901.7).

export default defineCard({
  name: "Onakke Catacomb",
  colors: [],
  types: ["plane"],
  subtypes: ["Shandalar"],
  text: "All creatures are black and have deathtouch.\nWhenever chaos ensues, creatures you control get +1/+0 and gain first strike until end of turn.",
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature" } },
      setColors: ["B"],
      grantKeywords: ["deathtouch"],
      text: "All creatures are black and have deathtouch.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt-all", filter: { type: "creature", controlledBy: "you" }, power: 1, toughness: 0, duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: { type: "creature", controlledBy: "you" }, keyword: "first-strike", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: "Whenever chaos ensues, creatures you control get +1/+0 and gain first strike until end of turn.",
    },
  ],
});
