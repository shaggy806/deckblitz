import { defineCard } from "../define.js";

// OPCA. The turn order runs the other way from here on, reversed again by the
// next one (Aeon Engine's `reverse-turn-order`); the planeswalk away from it is
// rule 312.7's, once this has left the stack.

const TEXT =
  "When you encounter Time Distortion, reverse the game's turn order. (For example, if play had proceeded clockwise around the table, it now goes counterclockwise. Then planeswalk away from this phenomenon.)";

export default defineCard({
  name: "Time Distortion",
  colors: [],
  types: ["phenomenon"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "reverse-turn-order" },
      resolve: null,
      text: TEXT,
    },
  ],
});
