import { defineCard } from "../define.js";

// An X/X red Cat with haste (Cat Café). It prints 0/0: the effect that makes it
// sets its size (`create-token`'s `basePt`). No token printing of it in the
// Oracle snapshot.
export default defineCard({
  name: "X/X Red Cat Token (Haste)",
  tokenName: "Cat Token",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Cat"],
  power: 0,
  toughness: 0,
  keywords: ["haste"],
  text: "Haste",
});
