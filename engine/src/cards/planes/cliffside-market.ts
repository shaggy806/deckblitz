import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

const LIFE_TEXT =
  "When you planeswalk to Cliffside Market and at the beginning of your upkeep, you may exchange life totals with target player.";
const CHAOS_TEXT = "Whenever chaos ensues, exchange control of two target permanents that share a card type.";

const EXCHANGE_LIFE = {
  kind: "may",
  prompt: "Exchange life totals with that player?",
  effect: { kind: "exchange-life-totals", second: { target: 0 } },
} as const;

export default defineCard({
  name: "Cliffside Market",
  colors: [],
  types: ["plane"],
  subtypes: ["Mercadia"],
  text: `${LIFE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: ["player"],
      effect: EXCHANGE_LIFE,
      resolve: null,
      text: LIFE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: ["player"],
      effect: EXCHANGE_LIFE,
      resolve: null,
      text: LIFE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["permanent", { kind: "other", of: "permanent", than: { slot: 0 }, shares: { kind: "card" } }],
      effect: { kind: "exchange-control", objects: [0, 1] },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
