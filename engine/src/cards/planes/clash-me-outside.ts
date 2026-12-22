import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). "When you planeswalk here" is "when you planeswalk
// to Clash Me Outside". "Clash with each opponent" is taken as one clash with
// each of them, in turn order, each with a winner of its own; a tied clash has
// none (rule 701.30d). The winner casts the card from where they put it, the
// top or the bottom of their library, as the ability is still resolving.

const CLASH_TEXT =
  'When you planeswalk here and at the beginning of your upkeep, clash with each opponent. The winner creates an Omenpath enchantment token with "Sacrifice this enchantment: Choose one - Planeswalk; or chaos ensues. Activate only as a sorcery."';
const CHAOS_TEXT =
  "Whenever chaos ensues, clash with each opponent. The winner may cast the card they revealed without paying its mana cost.";

const FOR_AN_OMENPATH = {
  kind: "for-each-player",
  who: "each-opponent",
  effect: {
    kind: "clash",
    with: "that-player",
    winner: { kind: "create-token", token: "Omenpath Token (Planeswalk or Chaos)", count: 1 },
  },
} as const;

export default defineCard({
  name: "Clash Me Outside",
  colors: [],
  types: ["plane"],
  subtypes: ["Clashablanca"],
  text: `${CLASH_TEXT} (Each clashing player reveals the top card of their library, then puts that card on their choice of the top or bottom. A player wins if their card had a greater mana value.)\n${CHAOS_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: FOR_AN_OMENPATH,
      resolve: null,
      text: CLASH_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: FOR_AN_OMENPATH,
      resolve: null,
      text: CLASH_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-opponent",
        effect: { kind: "clash", with: "that-player", winner: { kind: "cast-now", target: 0, free: true } },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
