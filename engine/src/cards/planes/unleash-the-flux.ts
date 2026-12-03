import { defineCard } from "../define.js";


// WHO.

export default defineCard({
  name: "Unleash the Flux",
  colors: [],
  types: ["phenomenon"],
  text: "When you encounter Unleash the Flux, each player sacrifices a nonland permanent of their choice, then you flip a coin. If you lose the flip, repeat this process. (Then planeswalk away from this phenomenon.)",
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "repeat",
        effect: {
          kind: "sequence",
          effects: [
            { kind: "sacrifice", who: "each-player", filter: { notTypes: ["land"] }, count: 1 },
            { kind: "flip-coin" },
          ],
        },
        again: { kind: "this-way", what: "flips-lost" },
      },
      resolve: null,
      text: "When you encounter Unleash the Flux, each player sacrifices a nonland permanent of their choice, then you flip a coin. If you lose the flip, repeat this process.",
    },
  ],
});
