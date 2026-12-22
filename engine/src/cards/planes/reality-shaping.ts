import { defineCard } from "../define.js";


// MOC.

export default defineCard({
  name: "Reality Shaping",
  colors: [],
  types: ["phenomenon"],
  text: "When you encounter Reality Shaping, starting with you, each player may put a permanent card from their hand onto the battlefield. (Then planeswalk away from this phenomenon.)",
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "each-player-may",
        who: "each-player",
        startingWithYou: true,
        oneAtATime: true,
        prompt: "Put a permanent card from your hand onto the battlefield?",
        effect: {
          kind: "look-and-choose",
          zone: "hand",
          min: 1,
          max: 1,
          filter: { typesAnyOf: ["artifact", "battle", "creature", "enchantment", "land", "planeswalker"] },
          destination: "battlefield",
          leftover: "stay",
        },
      },
      resolve: null,
      text: "When you encounter Reality Shaping, starting with you, each player may put a permanent card from their hand onto the battlefield.",
    },
  ],
});
