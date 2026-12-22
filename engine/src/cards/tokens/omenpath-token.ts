import { defineCard } from "../define.js";

// Omenpath Instability's (Unknown Event playtest card): a colorless
// enchantment token.
const TEXT = "Sacrifice this enchantment: Planeswalk. Activate only as a sorcery.";

export default defineCard({
  name: "Omenpath Token",
  colors: [],
  types: ["enchantment"],
  subtypes: ["Omenpath"],
  text: TEXT,
  activated: [
    {
      cost: { mana: null, tap: false, sacrifice: "self" },
      sorcerySpeed: true,
      targets: [],
      effect: { kind: "planeswalk" },
      resolve: null,
      text: TEXT,
    },
  ],
});
