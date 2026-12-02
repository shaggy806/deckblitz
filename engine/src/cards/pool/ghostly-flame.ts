import { defineCard } from "../define.js";

// EDHREC rank 31971.
//
// Rulings:
//   If the source has more than one color but at least one is red or black,
//   then the damage is colorless and all the other colors are forgotten.
//   Does not make red and black spells and permanents colorless. They still
//   have color. The spells just act like colorless sources when dealing damage.
//   It does not change the color of the source, so that things that trigger on
//   a red spell doing damage will still trigger.
//
// - `colorlessDamageSources`: read wherever the damage is looked at
//   (protection, a prevention or replacement effect's source filter), never
//   by targeting or triggers.
const TEXT = "Black and/or red permanents and spells are colorless sources of damage.";

export default defineCard({
  name: "Ghostly Flame",
  manaCost: "{B}{R}",
  colors: ["B", "R"],
  types: ["enchantment"],
  text: TEXT,
  static: [
    {
      affects: { scope: "self" },
      colorlessDamageSources: { anyOf: [{ colors: ["B"] }, { colors: ["R"] }] },
      text: TEXT,
    },
  ],
});
