import { defineCard } from "../define.js";

// EDHREC rank 28525.

export default defineCard({
  name: "Abyssal Lotus",
  manaCost: "{0}",
  colors: [],
  types: ["artifact"],
  text: "This artifact enters tapped.\nDescend 8 — {T}, Exile this artifact: Add three mana of any one color. Activate only if there are eight or more permanent cards in your graveyard.",
  activated: [
    {
      cost: { mana: null, tap: true, do: { kind: "exile", target: "source" } },
      targets: [],
      effect: { kind: "add-mana", mana: "any-color", amount: 3 },
      condition: { kind: "cards-in-graveyard", atLeast: 8, filter: { notTypes: ["instant", "sorcery"] } },
      resolve: null,
      text: "Descend 8 — {T}, Exile this artifact: Add three mana of any one color. Activate only if there are eight or more permanent cards in your graveyard.",
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", tapped: true },
      text: "This artifact enters tapped.",
    },
  ],
});
