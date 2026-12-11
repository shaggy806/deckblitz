import { defineCard } from "../define.js";

// EDHREC rank 23265.

export default defineCard({
  name: "Ring of Unity",
  manaCost: "{7}",
  colors: [],
  types: ["artifact"],
  text: "Artifacts you control have \"{T}: Add {C}{C}.\"",
  static: [
    {
      affects: { scope: "filter", filter: { type: "artifact", controlledBy: "you" } },
      grantsActivated: [
        {
          cost: { mana: null, tap: true },
          targets: [],
          effect: { kind: "add-mana", mana: "C", amount: 2 },
          resolve: null,
          text: "{T}: Add {C}{C}.",
        },
      ],
      text: "Artifacts you control have \"{T}: Add {C}{C}.\"",
    },
  ],
});
