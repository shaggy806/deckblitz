import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO.

const SUSPEND_TEXT =
  "When you planeswalk to Amy's Home and at the beginning of your upkeep, you may exile a nonland card from your hand with a number of time counters on it equal to its mana value. If it doesn't have suspend, it gains suspend.";
const CHAOS_TEXT =
  "Whenever chaos ensues, time travel. (For each suspended card you own and each permanent you control with a time counter on it, you may add or remove a time counter.)";

const EXILE_AND_SUSPEND = {
  kind: "sequence",
  effects: [
    {
      kind: "look-and-choose",
      zone: "hand",
      min: 0,
      max: 1,
      filter: { notTypes: ["land"] },
      destination: "exile",
      leftover: "stay",
    },
    { kind: "give-suspend", timeCounters: "mana-value" },
  ],
} as const;

export default defineCard({
  name: "Amy's Home",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${SUSPEND_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: EXILE_AND_SUSPEND,
      resolve: null,
      text: SUSPEND_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: EXILE_AND_SUSPEND,
      resolve: null,
      text: SUSPEND_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "time-travel" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
