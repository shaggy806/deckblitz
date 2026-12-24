import { defineCard } from "../define.js";

// Chosen as it resolves, no target; with no creature of yours it only destroys
// (its rulings).
export default defineCard({
  name: "Time Wipe",
  manaCost: "{2}{W}{W}{U}",
  colors: ["W", "U"],
  types: ["sorcery"],
  text: "Return a creature you control to its owner's hand, then destroy all creatures.",
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "choose-permanents",
        filter: { type: "creature", controlledBy: "you" },
        min: 1,
        upTo: 1,
        then: { kind: "return-to-hand", target: 0 },
        prompt: "Return a creature you control to its owner's hand",
      },
      { kind: "destroy-all", filter: { type: "creature" } },
    ],
  },
});
