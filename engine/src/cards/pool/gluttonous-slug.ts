import { defineCard } from "../define.js";
import { evolve } from "../helpers.js";

export default defineCard({
  name: "Gluttonous Slug",
  manaCost: "{1}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Slug", "Horror"],
  power: 0,
  toughness: 3,
  keywords: ["menace"],
  text: "Menace\nEvolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)",
  triggered: [evolve()],
});
