import { defineCard } from "../define.js";

// EDHREC rank 24260.
// Triggers after the shuffle (the ruling), for any player whose own spell or
// ability shuffled their library — not a library an opponent's effect made
// them shuffle.
const TEXT =
  "Whenever a spell or ability causes its controller to shuffle their library, that player puts a card from their hand on top of their library.";

export default defineCard({
  name: "Widespread Panic",
  manaCost: "{2}{R}",
  colors: ["R"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "event", event: "shuffles-library-by-own-effect", who: "any" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "trigger-player",
        effect: {
          kind: "look-and-choose",
          zone: "hand",
          player: "that-player",
          min: 1,
          max: 1,
          destination: "library-top",
          leftover: "stay",
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
