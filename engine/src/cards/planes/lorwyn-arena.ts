import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). "When you planeswalk here" is "when you planeswalk
// to Lorwyn Arena". The opponent clashed with is a target here, not chosen as
// it resolves (rule 701.30b). Any clash the planar controller wins counts for
// the second ability, whoever started it (Marvo, Deep Operative's).

const CLASH_TEXT = "When you planeswalk here, and at the beginning of your upkeep, clash with target opponent.";
const WIN_TEXT = "Whenever you win a clash, draw a card. Then you may cast a spell from your hand without paying its mana cost.";
const CHAOS_TEXT = "Whenever chaos ensues, clash with target opponent.";

const CLASH = { kind: "clash", with: { target: 0 } } as const;

export default defineCard({
  name: "Lorwyn Arena",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: `${CLASH_TEXT} (Each clashing player reveals the top card of their library, then puts that card on their choice of the top or bottom. A player wins if their card had a greater mana value.)\n${WIN_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: ["opponent"],
      effect: CLASH,
      resolve: null,
      text: CLASH_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: ["opponent"],
      effect: CLASH,
      resolve: null,
      text: CLASH_TEXT,
    },
    {
      trigger: { on: "clashes", who: "you", won: true },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 1 },
          { kind: "cast-now", from: "hand", free: true },
        ],
      },
      resolve: null,
      text: WIN_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["opponent"],
      effect: CLASH,
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
