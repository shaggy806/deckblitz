import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. "When Aretopolis has ten or more scroll counters on it" is a state
// trigger (rule 603.8), true as the tenth counter goes on: it waits for the
// life or the cards that counter brings. Turned up again, the plane is a new
// object with no counters (901.7a).

const SCROLL_TEXT =
  "When you planeswalk to Aretopolis and at the beginning of your upkeep, put a scroll counter on Aretopolis, then you gain life equal to the number of scroll counters on it.";
const TEN_TEXT = "When Aretopolis has ten or more scroll counters on it, planeswalk.";
const CHAOS_TEXT = "Whenever chaos ensues, put a scroll counter on Aretopolis, then draw cards equal to the number of scroll counters on it.";

const SCROLL = { kind: "add-counter", target: "source", counter: "scroll", amount: 1 } as const;
const SCROLLS = { countersOn: "source", counter: "scroll" } as const;
const SCROLL_FOR_LIFE = {
  kind: "sequence",
  effects: [SCROLL, { kind: "gain-life", amount: SCROLLS }],
} as const;

export default defineCard({
  name: "Aretopolis",
  colors: [],
  types: ["plane"],
  subtypes: ["Kephalai"],
  text: `${SCROLL_TEXT}\n${TEN_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: SCROLL_FOR_LIFE,
      resolve: null,
      text: SCROLL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: SCROLL_FOR_LIFE,
      resolve: null,
      text: SCROLL_TEXT,
    },
    {
      trigger: { on: "state", state: { kind: "self-counters", counter: "scroll", compare: { op: "gte", n: 10 } } },
      targets: [],
      effect: { kind: "planeswalk" },
      resolve: null,
      text: TEN_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "sequence", effects: [SCROLL, { kind: "draw", amount: SCROLLS }] },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
