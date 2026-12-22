import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Cards exiled with this plane are those its first ability exiled since it
// was turned face up (rules 607.2a, 901.7a) and that are in exile still. A token
// that dies has its controller scry, and leaves no card to count.

const DIES_TEXT = "Whenever a creature dies, exile it. Its controller scries 1.";
const CHAOS_TEXT =
  "Whenever chaos ensues, create X 3/3 black Dalek artifact creature tokens with menace, where X is one plus the number of cards exiled with Gardens of Tranquil Repose.";

export default defineCard({
  name: "Gardens of Tranquil Repose",
  colors: [],
  types: ["plane"],
  subtypes: ["Necros"],
  text: `Suspended Animation — ${DIES_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "dies", who: "any", filter: { type: "creature" } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "exile", target: "trigger-object", linked: true },
          { kind: "as-player", who: "trigger-controller", effect: { kind: "scry", amount: 1 } },
        ],
      },
      resolve: null,
      text: DIES_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "create-token",
        token: "Dalek Token",
        count: { sum: [1, { aggregate: "count", filter: {}, in: "exiled-with-source" }] },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
