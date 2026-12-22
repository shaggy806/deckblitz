import { defineCard } from "../define.js";

// Each Wicker Picker's kicker is its own, payable once a spell (ruling), and
// the sticker goes on as the cost is paid, before the spell counts as cast: a
// "whenever you cast" trigger sees it. A spell its caster doesn't own still
// gives the ticket counter (rule 123.3b).
const TEXT =
  "Creature spells you cast have sticker kicker {1}. (You may pay an additional {1} as you cast a creature spell. If you do, you get {TK}, then you may put a sticker on it.)";

export default defineCard({
  name: "Wicker Picker",
  manaCost: "{3}",
  colors: [],
  types: ["artifact", "creature"],
  subtypes: ["Scarecrow", "Guest"],
  power: 2,
  toughness: 3,
  text: TEXT,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: { filter: { type: "creature" }, keywordValues: [{ keyword: "sticker-kicker", cost: "{1}" }] },
      text: TEXT,
    },
  ],
});
