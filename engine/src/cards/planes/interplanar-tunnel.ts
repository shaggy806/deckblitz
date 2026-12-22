import { defineCard } from "../define.js";

// OPCA. The plane put on top is the one planeswalked to next, as rule 312.7
// planeswalks away from this once its ability has left the stack.

const TEXT =
  "When you encounter Interplanar Tunnel, reveal cards from the top of your planar deck until you reveal five plane cards. Put a plane card from among them on top of your planar deck, then put the rest of the revealed cards on the bottom in a random order. (Then planeswalk away from this phenomenon.)";

export default defineCard({
  name: "Interplanar Tunnel",
  colors: [],
  types: ["phenomenon"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "reveal-planar-deck", reveal: { untilPlanes: 5 }, then: "one-on-top", rest: "random" },
      resolve: null,
      text: TEXT,
    },
  ],
});
