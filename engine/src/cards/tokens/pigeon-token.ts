import { defineCard } from "../define.js";

/** New Coopenna's 1/1 white Pigeon with flying: a Pigeon and no Bird. No token
 * printing in the Oracle snapshot. */
export default defineCard({
  name: "Pigeon Token",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Pigeon"],
  power: 1,
  toughness: 1,
  keywords: ["flying"],
  text: "Flying",
});
