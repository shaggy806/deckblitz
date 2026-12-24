import { defineCard } from "../define.js";
import { evolve } from "../helpers.js";

export default defineCard({
  name: "Cloudfin Raptor",
  manaCost: "{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Bird", "Mutant"],
  power: 0,
  toughness: 1,
  keywords: ["flying"],
  text: "Flying\nEvolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)",
  triggered: [evolve()],
});
