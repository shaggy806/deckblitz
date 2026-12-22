import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. "Here" is Sky Deck itself. Its glass counters do
// nothing until the plane is left; then everything with one is destroyed, a
// land that has come by one included, whoever put it there.

const GLASS_TEXT =
  "Whenever you planeswalk here, at the beginning of your upkeep, or whenever chaos ensues, put a glass counter on up to one target nonland permanent.";
const AWAY_TEXT = "When you planeswalk away from here, destroy all permanents with glass counters on them.";

const GLASS = {
  targets: [{ kind: "optional", of: "nonland-permanent" }],
  effect: { kind: "add-counter", target: 0, counter: "glass", amount: 1 },
  resolve: null,
  text: GLASS_TEXT,
} as const;

export default defineCard({
  name: "Sky Deck",
  colors: [],
  types: ["plane"],
  subtypes: ["Chicago"],
  text: `${GLASS_TEXT}\n${AWAY_TEXT}`,
  triggered: [
    // One ability with three trigger events (rule 603.2), as three triggers.
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...GLASS },
    { trigger: { on: "step-begins", step: "upkeep", who: "you" }, ...GLASS },
    { trigger: CHAOS, ...GLASS },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: { kind: "destroy-all", filter: { counters: { kind: "glass", compare: { op: "gte", n: 1 } } } },
      resolve: null,
      text: AWAY_TEXT,
    },
  ],
});
