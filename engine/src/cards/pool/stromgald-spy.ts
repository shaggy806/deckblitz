import { defineCard } from "../define.js";

// Ophidian's shape: the may's `then` is "if you do". The revealed hand is a
// player effect on the defending player that ends when the Spy leaves the
// battlefield (rule 611.2b's "for as long as").
const TEXT =
  "Whenever this creature attacks and isn't blocked, you may have defending player play with their hand revealed for as long as this creature remains on the battlefield. If you do, this creature assigns no combat damage this turn.";

export default defineCard({
  name: "Stromgald Spy",
  manaCost: "{3}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Human", "Rogue"],
  power: 2,
  toughness: 4,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "attacks-unblocked", who: "self" },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Have defending player play with their hand revealed? Stromgald Spy then assigns no combat damage.",
        effect: { kind: "player-effect", duration: "while-source", handRevealed: { defendingPlayerOf: "source" } },
        then: { kind: "assigns-no-combat-damage", target: "source" },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
