import { defineCard } from "../define.js";
import { crew } from "../helpers.js";

/** Grachtengordel's 3/2 colorless Rondvaartboot Vehicle artifact token with
 * crew 1: no token printing in the Oracle snapshot. */
export default defineCard({
  name: "Rondvaartboot Vehicle Token",
  colors: [],
  types: ["artifact"],
  subtypes: ["Rondvaartboot", "Vehicle"],
  power: 3,
  toughness: 2,
  text: "Crew 1 (Tap any number of creatures you control with total power 1 or more: This token becomes an artifact creature until end of turn.)",
  activated: [crew(1)],
});
