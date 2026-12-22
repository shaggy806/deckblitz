import { defineCard } from "../define.js";

// EDHREC rank 10918. Duskmourn Commander. Only a Planechase game has a planar
// die (rule 901.3): outside one, the first ability does exactly nothing.
const PLANAR_TEXT =
  "If you would roll one or more planar dice, instead roll that many planar dice plus one and ignore one.";

export default defineCard({
  name: "Ichor Elixir",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  text: `${PLANAR_TEXT}\n{T}: Add {C}{C}.`,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "would-roll-dice", planar: true, who: "you", instead: { modify: { plus: 1 } }, ignoreChosen: true },
      text: PLANAR_TEXT,
    },
  ],
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [],
      effect: { kind: "add-mana", mana: "C", amount: 2 },
      resolve: null,
      text: "{T}: Add {C}{C}.",
    },
  ],
});
