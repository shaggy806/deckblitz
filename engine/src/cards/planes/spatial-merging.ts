import { defineCard } from "../define.js";

// MOC. Planeswalking to the two is planeswalking away from this (rule
// 701.31b), so 312.7 has nothing left to do; both planes are left together the
// next time (901.11c).

const TEXT =
  "When you encounter Spatial Merging, reveal cards from the top of your planar deck until you reveal two plane cards. Simultaneously planeswalk to both of them. Put all other cards revealed this way on the bottom of your planar deck in any order.";

export default defineCard({
  name: "Spatial Merging",
  colors: [],
  types: ["phenomenon"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "reveal-planar-deck", reveal: { untilPlanes: 2 }, then: "planeswalk" },
      resolve: null,
      text: TEXT,
    },
  ],
});
