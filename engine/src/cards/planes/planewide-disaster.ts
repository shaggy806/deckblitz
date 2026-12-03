import { defineCard } from "../define.js";

// MOC.

export default defineCard({
  name: "Planewide Disaster",
  colors: [],
  types: ["phenomenon"],
  text: "When you encounter Planewide Disaster, destroy all creatures. (Then planeswalk away from this phenomenon.)",
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "destroy-all", filter: { type: "creature" } },
      resolve: null,
      text: "When you encounter Planewide Disaster, destroy all creatures.",
    },
  ],
});
