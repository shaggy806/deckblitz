import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Feeding Grounds",
  colors: [],
  types: ["plane"],
  subtypes: ["Muraganda"],
  text: "Red spells cost {1} less to cast.\nGreen spells cost {1} less to cast.\nWhenever chaos ensues, put X +1/+1 counters on target creature, where X is that creature's mana value.",
  static: [
    { affects: { scope: "self" }, costModification: { applies: { colors: ["R"] }, reduceGeneric: 1 }, text: "Red spells cost {1} less to cast." },
    { affects: { scope: "self" }, costModification: { applies: { colors: ["G"] }, reduceGeneric: 1 }, text: "Green spells cost {1} less to cast." },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: { manaValueOf: 0 } },
      resolve: null,
      text: "Whenever chaos ensues, put X +1/+1 counters on target creature, where X is that creature's mana value.",
    },
  ],
});
