import { defineCard } from "../define.js";

// EDHREC rank 31626. Ruling: this affects both cycling and landcycling —
// typecycling abilities are cycling abilities (rule 702.29f).

export default defineCard({
  name: "Stabilizer",
  manaCost: "{2}",
  colors: [],
  types: ["artifact"],
  text: "Players can't cycle cards.",
  static: [
    {
      affects: { scope: "self" },
      prohibits: [{ act: "activate", who: "each-player", only: "cycling", anyZone: true }],
      text: "Players can't cycle cards.",
    },
  ],
});
