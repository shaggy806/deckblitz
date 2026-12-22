import { defineCard } from "../define.js";

// Omenpath Instability's (Unknown Event playtest card): a colorless
// enchantment token.
const TEXT = "Sacrifice this enchantment: Chaos ensues. Activate only as a sorcery.";

export default defineCard({
  name: "Entropy Token",
  colors: [],
  types: ["enchantment"],
  subtypes: ["Entropy"],
  text: TEXT,
  activated: [
    {
      cost: { mana: null, tap: false, sacrifice: "self" },
      sorcerySpeed: true,
      targets: [],
      effect: { kind: "chaos-ensues" },
      resolve: null,
      text: TEXT,
    },
  ],
});
