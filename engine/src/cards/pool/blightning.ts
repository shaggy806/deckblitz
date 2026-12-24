import { defineCard } from "../define.js";

export default defineCard({
  name: "Blightning",
  manaCost: "{1}{B}{R}",
  colors: ["B", "R"],
  types: ["sorcery"],
  text: "Blightning deals 3 damage to target player or planeswalker. That player or that planeswalker's controller discards two cards.",
  targets: ["player-or-planeswalker"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "damage", amount: 3, target: 0 },
      { kind: "discard", target: { controllerOf: 0 }, amount: 2 },
    ],
  },
});
