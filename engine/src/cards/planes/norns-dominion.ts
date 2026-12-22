import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Oblivion Stone's fate counters: a land never needs one, but loses
// any it has.

const AWAY_TEXT =
  "When you planeswalk away from Norn's Dominion, destroy each nonland permanent without a fate counter on it, then remove all fate counters from all permanents.";
const CHAOS_TEXT = "Whenever chaos ensues, you may put a fate counter on target permanent.";

export default defineCard({
  name: "Norn's Dominion",
  colors: [],
  types: ["plane"],
  subtypes: ["New Phyrexia"],
  text: `${AWAY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "destroy-all", filter: { notTypes: ["land"], counters: { kind: "fate", compare: { op: "eq", n: 0 } } } },
          { kind: "remove-counter-all", filter: {}, counter: "fate", amount: "all" },
        ],
      },
      resolve: null,
      text: AWAY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["permanent"],
      effect: {
        kind: "may",
        prompt: "Put a fate counter on that permanent?",
        effect: { kind: "add-counter", target: 0, counter: "fate", amount: 1 },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
