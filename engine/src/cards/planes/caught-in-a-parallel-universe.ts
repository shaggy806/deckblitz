import { defineCard } from "../define.js";

// WHO.

const TEXT =
  "When you encounter Caught in a Parallel Universe, each player chooses a creature controlled by the player to their left. Each player creates a token that's a copy of the creature they chose, except it has menace.";

export default defineCard({
  name: "Caught in a Parallel Universe",
  colors: [],
  types: ["phenomenon"],
  text: `${TEXT} (Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      // Every choice in turn order from the active player, then the tokens all
      // at once (rule 101.4). Nothing to choose, no token (101.3).
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "vote",
            choose: true,
            for: {
              permanent: { type: "creature", controlledBy: "player-to-your-left" },
              own: true,
              prompt: "Choose a creature controlled by the player to your left to create a token copy of",
            },
          },
          {
            kind: "for-each-voted",
            which: "voted",
            eachVote: true,
            simultaneous: true,
            effect: { kind: "create-token-copy", of: 0, count: 1, who: "that-player", exceptions: { keywords: ["menace"] } },
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
