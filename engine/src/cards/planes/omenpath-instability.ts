import { defineCard } from "../define.js";

// Unknown Event playtest card. Both tokens are colorless enchantments whose
// abilities say "Chaos ensues" (rule 311.7) and "Planeswalk" (701.31a): any
// player's to activate in their own main phase, wherever the game has got to.
// Its last line is 312.7's, in reminder text.

const TEXT =
  'When you encounter this phenomenon, each player creates an Entropy enchantment token with "Sacrifice this enchantment: Chaos ensues. Activate only as a sorcery" and an Omenpath enchantment token with "Sacrifice this enchantment: Planeswalk. Activate only as a sorcery."';

export default defineCard({
  name: "Omenpath Instability",
  colors: [],
  types: ["phenomenon"],
  text: `${TEXT} (Then Planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "create-token", token: "Entropy Token", count: 1, who: "each-player" },
          { kind: "create-token", token: "Omenpath Token", count: 1, who: "each-player" },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
