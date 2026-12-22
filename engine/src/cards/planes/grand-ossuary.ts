import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. The dying creature's controller chooses the targets among their own
// creatures and divides the counters as the trigger goes on the stack (rules
// 601.2d, 603.3d), and puts them; the ability stays the planar controller's.

const DIES_TEXT =
  "Whenever a creature dies, its controller distributes a number of +1/+1 counters equal to its power among any number of target creatures they control.";
const CHAOS_TEXT =
  "Whenever chaos ensues, each player exiles all creatures they control and creates X 1/1 green Saproling creature tokens, where X is the total power of the creatures they exiled this way. Then planeswalk.";

export default defineCard({
  name: "Grand Ossuary",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${DIES_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "dies", who: "any", filter: { type: "creature" } },
      targetsChosenBy: "trigger-object-controller",
      targets: [{ kind: "any-number", of: { kind: "permanent", filter: { type: "creature", controlledBy: "chooser" } } }],
      divided: { total: { powerOf: "trigger-object" }, slot: 0, of: "+1/+1 counters" },
      effect: { kind: "as-player", who: "trigger-controller", effect: { kind: "counters-divided", from: 0, counter: "+1/+1" } },
      resolve: null,
      text: DIES_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "exile-all", filter: { type: "creature" } },
          {
            kind: "create-token",
            token: "Saproling Token",
            who: "each-player",
            // Each creature's power as it last existed (rule 608.2h).
            count: { aggregate: "sum", of: "power", filter: {}, in: { thisWay: "exiled", who: "each" } },
          },
          { kind: "planeswalk" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
