import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const COPY_TEXT =
  "At the beginning of combat on your turn, up to one target creature you control becomes a copy of target creature an opponent controls.";
const CHAOS_TEXT =
  "Will of the council — Whenever chaos ensues, starting with you, each player votes for a creature you don't control. Exile each creature with the most votes or tied for most votes.";

export default defineCard({
  name: "Prime Minister's Cabinet Room",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${COPY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "you" },
      targets: [{ kind: "optional", of: "creature-you-control" }, "creature-an-opponent-controls"],
      // No duration: it stays that copy (rule 611.2a).
      effect: { kind: "become-copy", target: 0, of: 1 },
      resolve: null,
      text: COPY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "vote", for: { permanent: { type: "creature", controlledBy: "opponent" } } },
          { kind: "for-each-voted", which: "most", simultaneous: true, effect: { kind: "exile", target: 0 } },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
