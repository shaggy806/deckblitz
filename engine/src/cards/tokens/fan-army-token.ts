import { defineCard } from "../define.js";

/** The Sphere's 0/0 red Fan Army, where amassing makes a black one (rule
 * 701.47a): it lives by the +1/+1 counters the same instruction puts on it. No
 * token printing in the Oracle snapshot. */
export default defineCard({
  name: "Fan Army Token",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Fan", "Army"],
  power: 0,
  toughness: 0,
});
