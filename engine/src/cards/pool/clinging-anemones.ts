import { defineCard } from "../define.js";
import { evolve } from "../helpers.js";

export default defineCard({
  name: "Clinging Anemones",
  manaCost: "{3}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Jellyfish"],
  power: 1,
  toughness: 4,
  keywords: ["defender"],
  text: "Defender\nEvolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)",
  triggered: [evolve()],
});
