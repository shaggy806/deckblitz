import { defineCard } from "../define.js";

// Unknown Event playtest card. A player who has the least life, or is tied for it, is one
// with no more life than any other player still in the game: they create two tokens, every
// other player one, all of them at the same time.

const TEXT =
  "When you encounter this phenomenon, each player creates a Pizza token. If that player has the least life or is tied for the least life, they create two Pizza tokens instead.";

export default defineCard({
  name: "That's Enough Slices",
  colors: [],
  types: ["phenomenon"],
  text: `${TEXT} (A Pizza token is a Food artifact with "{2}, {T}, Sacrifice this token: You gain 6 life.")\n(Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        simultaneous: true,
        effect: {
          kind: "conditional",
          condition: {
            kind: "of-player",
            player: "that-player",
            condition: { kind: "player-compare", stat: "life", compare: "more", than: "an-opponent" },
          },
          then: { kind: "create-token", token: "Pizza Token", count: 1, who: "that-player" },
          else: { kind: "create-token", token: "Pizza Token", count: 2, who: "that-player" },
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
