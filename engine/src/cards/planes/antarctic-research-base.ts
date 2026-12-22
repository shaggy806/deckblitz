import { defineCard } from "../define.js";
import { investigate } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const CLUE_TEXT = "When you planeswalk to Antarctic Research Base and at the beginning of your upkeep, investigate.";
const CHAOS_TEXT =
  "Whenever chaos ensues, put X +1/+1 counters on target creature you control, where X is the number of artifacts you control. It becomes a Plant in addition to its other types.";

export default defineCard({
  name: "Antarctic Research Base",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${CLUE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: investigate(),
      resolve: null,
      text: CLUE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: investigate(),
      resolve: null,
      text: CLUE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature-you-control"],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "add-counter",
            target: 0,
            counter: "+1/+1",
            amount: { countOf: { type: "artifact", controlledBy: "you" } },
          },
          { kind: "become", target: 0, addSubtypes: ["Plant"], duration: "permanent" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
