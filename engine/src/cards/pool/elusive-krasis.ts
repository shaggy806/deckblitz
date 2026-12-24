import { defineCard } from "../define.js";
import { evolve } from "../helpers.js";

export default defineCard({
  name: "Elusive Krasis",
  manaCost: "{1}{G}{U}",
  colors: ["U", "G"],
  types: ["creature"],
  subtypes: ["Fish", "Mutant"],
  power: 0,
  toughness: 4,
  text: "This creature can't be blocked.\nEvolve (Whenever a creature you control enters, if that creature has greater power or toughness than this creature, put a +1/+1 counter on this creature.)",
  triggered: [evolve()],
  static: [
    {
      affects: { scope: "self" },
      grantKeywords: ["unblockable"],
      text: "This creature can't be blocked.",
    },
  ],
});
