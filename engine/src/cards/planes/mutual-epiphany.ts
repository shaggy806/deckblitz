import { defineCard } from "../define.js";

// MOC.

export default defineCard({
  name: "Mutual Epiphany",
  colors: [],
  types: ["phenomenon"],
  text: "When you encounter Mutual Epiphany, each player draws four cards. (Then planeswalk away from this phenomenon.)",
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "draw", amount: 4, who: "each-player" },
      resolve: null,
      text: "When you encounter Mutual Epiphany, each player draws four cards.",
    },
  ],
});
