import { defineCard } from "../define.js";

// EDHREC rank 31846. Ironclaw Orcs' blocking restriction (rule 509.1b), the
// power compared with the enchanted creature's toughness as blockers are
// declared: `{ toughnessOf: "attached" }`, read from the Aura's side.

const BLOCK_TEXT =
  "Enchanted creature can't block creatures with power equal to or greater than the enchanted creature's toughness.";

export default defineCard({
  name: "Ironclaw Curse",
  manaCost: "{R}",
  colors: ["R"],
  types: ["enchantment"],
  subtypes: ["Aura"],
  text: `Enchant creature\nEnchanted creature gets -0/-1.\n${BLOCK_TEXT}`,
  targets: ["creature"],
  static: [
    {
      affects: { scope: "attached" },
      grantPt: [0, -1],
      text: "Enchanted creature gets -0/-1.",
    },
    {
      affects: { scope: "attached" },
      restrictions: [
        { kind: "cant-block", attackers: { power: { op: "gte", n: { amount: { toughnessOf: "attached" } } } } },
      ],
      text: BLOCK_TEXT,
    },
  ],
});
