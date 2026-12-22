import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC. The three lands aren't targets, and may be anyone's (Frantic
// Search's shape, and its ruling).

const MAP_TEXT = "When you planeswalk to this plane and at the beginning of your upkeep, create a Map token.";
const CHAOS_TEXT = "Whenever chaos ensues, draw two cards, then discard two cards. Untap up to three lands.";

const MAP = { kind: "create-token", token: "Map Token", count: 1 } as const;

export default defineCard({
  name: "Fblthp: Completely, Utterly, Totally Lost",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text: `${MAP_TEXT} (It's an artifact with "{1}, {T}, Sacrifice this token: Target creature you control explores. Activate only as a sorcery.")\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: MAP,
      resolve: null,
      text: MAP_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: MAP,
      resolve: null,
      text: MAP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 2 },
          { kind: "discard", target: "you", amount: 2 },
          {
            kind: "choose-permanents",
            filter: { type: "land" },
            upTo: 3,
            then: { kind: "untap", target: 0 },
            prompt: "Untap up to three lands",
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
