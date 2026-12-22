import { defineCard } from "../define.js";

// "A Pizza token is a Food artifact with …" (That's Enough Slices): named Pizza,
// a Food by its type. No token printing of it in the Oracle snapshot.
const EAT = "{2}, {T}, Sacrifice this token: You gain 6 life.";

export default defineCard({
  name: "Pizza Token",
  tokenName: "Pizza",
  colors: [],
  types: ["artifact"],
  subtypes: ["Food"],
  text: EAT,
  activated: [
    {
      cost: { mana: "{2}", tap: true, sacrifice: "self" },
      targets: [],
      effect: { kind: "gain-life", amount: 6 },
      resolve: null,
      text: EAT,
    },
  ],
});
