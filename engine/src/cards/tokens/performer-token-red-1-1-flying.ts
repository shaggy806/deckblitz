import { defineCard } from "../define.js";

// A 1/1 red Performer with flying (Jalira's Show). No token printing of it in
// the Oracle snapshot.
export default defineCard({
  name: "1/1 Red Performer Token (Flying)",
  tokenName: "Performer Token",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Performer"],
  power: 1,
  toughness: 1,
  keywords: ["flying"],
  text: "Flying",
});
