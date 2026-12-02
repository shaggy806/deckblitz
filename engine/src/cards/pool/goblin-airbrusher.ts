import { defineCard } from "../define.js";

// "Place" is "put" (Unfinity's wording; rule 123.3).
export default defineCard({
  name: "Goblin Airbrusher",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Goblin", "Employee"],
  power: 2,
  toughness: 1,
  text: "Whenever you place a sticker, create a Treasure token. If it's an art sticker, instead create two Treasure tokens. (They're artifacts with \"{T}, Sacrifice this token: Add one mana of any color.\")",
  triggered: [
    {
      trigger: { on: "event", event: "puts-sticker", by: "you" },
      targets: [],
      resolve: null,
      effect: {
        kind: "conditional",
        condition: { kind: "trigger-sticker", sticker: "art" },
        then: { kind: "create-token", token: "Treasure Token", count: 2 },
        else: { kind: "create-token", token: "Treasure Token", count: 1 },
      },
      text: "Whenever you place a sticker, create a Treasure token. If it's an art sticker, instead create two Treasure tokens.",
    },
  ],
});
