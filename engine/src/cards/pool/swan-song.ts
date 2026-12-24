import { defineCard } from "../define.js";

export default defineCard({
  name: "Swan Song",
  manaCost: "{U}",
  colors: ["U"],
  types: ["instant"],
  text:
    "Counter target enchantment, instant, or sorcery spell. " +
    "Its controller creates a 2/2 blue Bird creature token with flying.",
  targets: ["enchantment-instant-or-sorcery-spell"],
  effect: {
    kind: "sequence",
    effects: [
      // The token first, as Strix Serenade has it: whoever controls the spell
      // gets it, and once countered the card is only its owner's (a Bolt cast
      // off another's graveyard with Memory Plunder).
      { kind: "create-token", token: "2/2 Blue Bird Token", count: 1, who: "target-controller" },
      { kind: "counter", target: 0 },
    ],
  },
});
