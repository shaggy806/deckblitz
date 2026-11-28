import { defineCard } from "../define.js";

// EDHREC rank 30207.
//
// Rulings:
//   It really does mean "all creatures", including your opponent's.
//   The ability gives +2/+2 to all creatures which are not artifact creatures, as long as every
//     one of those creatures is of the same color. They can have additional colors beyond the
//     one they share, but they all have to share one color. If any creature is not of the shared
//     color, the bonus is lost.

const NONARTIFACT_CREATURE = { type: "creature", notTypes: ["artifact"] } as const;
const TEXT = "Nonartifact creatures get +2/+2 as long as they all share a color.";

export default defineCard({
  name: "Common Cause",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: TEXT,
  static: [
    {
      affects: { scope: "filter", filter: NONARTIFACT_CREATURE },
      condition: { kind: "all-share-a-color", filter: NONARTIFACT_CREATURE },
      grantPt: [2, 2],
      text: TEXT,
    },
  ],
});
