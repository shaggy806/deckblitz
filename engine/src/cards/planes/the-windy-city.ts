import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. The counter itself gives flying (rule 122.1b). The
// chaos ability does what airbending does (rule 701.65a) without the word, so
// nobody airbends; a token exiled has ceased to exist (111.7), and a land card
// can't be cast.

const COUNTER_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, put a flying counter on target nontoken creature you control without flying.";
const CHAOS_TEXT =
  "Whenever chaos ensues, exile target creature with flying. For as long as it remains exiled, its owner may cast it by paying {2} rather than paying its mana cost.";
const AWAY_TEXT = "When you planeswalk away from The Windy City, remove all flying counters from all creatures.";

const COUNTER = {
  targets: [{ kind: "permanent", whose: "you", filter: { type: "creature", token: false, notKeyword: "flying" } }],
  effect: { kind: "add-counter", target: 0, counter: "flying", amount: 1 },
  resolve: null,
  text: COUNTER_TEXT,
} as const;

export default defineCard({
  name: "The Windy City",
  colors: [],
  types: ["plane"],
  subtypes: ["Chicago"],
  text: `${COUNTER_TEXT}\n${CHAOS_TEXT}\n${AWAY_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...COUNTER },
    { trigger: { on: "step-begins", step: "upkeep", who: "you" }, ...COUNTER },
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", whose: "any", filter: { type: "creature", keyword: "flying" } }],
      effect: { kind: "exile", target: 0, airbend: "unnamed" },
      resolve: null,
      text: CHAOS_TEXT,
    },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: { kind: "remove-counter-all", filter: { type: "creature" }, counter: "flying", amount: "all" },
      resolve: null,
      text: AWAY_TEXT,
    },
  ],
});
