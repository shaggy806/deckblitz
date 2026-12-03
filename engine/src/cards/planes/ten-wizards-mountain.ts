import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Ten Wizards Mountain",
  colors: [],
  types: ["plane"],
  subtypes: ["Shenmeng"],
  text: "Whenever you roll the planar die, put a +1/+1 counter on up to one target creature.\nWhenever chaos ensues, creatures you control gain flying until end of turn.",
  triggered: [
    {
      trigger: { on: "event", event: "rolls-planar-die", who: "you" },
      targets: [{ kind: "optional", of: "creature" }],
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 },
      resolve: null,
      text: "Whenever you roll the planar die, put a +1/+1 counter on up to one target creature.",
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-keyword-all",
        filter: { type: "creature", controlledBy: "you" },
        keyword: "flying",
        duration: "end-of-turn",
      },
      resolve: null,
      text: "Whenever chaos ensues, creatures you control gain flying until end of turn.",
    },
  ],
});
