import { defineCard } from "../define.js";

// EDHREC rank 16508. The target player chooses, land by land, which mana
// ability to activate and its colour (the rulings; rule 605.3a); then they
// lose their unspent mana, what they had floating before included, and the
// caster adds what they lost.

export default defineCard({
  name: "Drain Power",
  manaCost: "{U}{U}",
  colors: ["U"],
  types: ["sorcery"],
  text: "Target player activates a mana ability of each land they control. Then that player loses all unspent mana and you add the mana lost this way.",
  targets: ["player"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "activate-mana-of-each-land", target: 0 },
      { kind: "lose-unspent-mana", target: 0, addLostTo: "you" },
    ],
  },
});
