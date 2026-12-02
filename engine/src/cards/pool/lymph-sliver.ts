import { defineCard } from "../define.js";

// EDHREC rank 18011.
// Absorb (rule 702.64a): "If a source would deal damage to this creature,
// prevent N of that damage" — granted to every Sliver creature in layer 6 as
// a static of its own (`grantsStatic`), so a Sliver that loses its abilities
// loses it, and each Lymph Sliver grants another instance (702.64c). Each
// applies to each source's damage separately (702.64b).
const TEXT = "All Sliver creatures have absorb 1. (If a source would deal damage to a Sliver, prevent 1 of that damage.)";

export default defineCard({
  name: "Lymph Sliver",
  manaCost: "{4}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Sliver"],
  power: 3,
  toughness: 3,
  text: TEXT,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", subtype: "Sliver" } },
      grantsStatic: [
        {
          affects: { scope: "self" },
          replacement: { event: "would-deal-damage", instead: { prevent: 1 }, to: "self" },
          text: "Absorb 1 (If a source would deal damage to this creature, prevent 1 of that damage.)",
        },
      ],
      text: TEXT,
    },
  ],
});
