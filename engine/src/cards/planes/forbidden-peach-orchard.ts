import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "When you planeswalk here" is "when you planeswalk to
// Forbidden Peach Orchard". The mana trigger adds no mana, so it isn't a mana ability
// (rule 605.1b) and uses the stack, as Forbidden Orchard's does.

const HERE_TEXT =
  "When you planeswalk here, each player draws a card. Then each player may put a land card from their hand onto the battlefield.";
const FOOD_TEXT = "Whenever you tap a nonbasic land for mana, each opponent creates a Food token.";
const CHAOS_TEXT =
  "Whenever chaos ensues, create an 0/0 green Worm creature token with trample. Put X +1/+1 counters on it, where X is the number of Foods on the battlefield.";

export default defineCard({
  name: "Forbidden Peach Orchard",
  colors: [],
  types: ["plane"],
  subtypes: ["Atlanta"],
  text: `${HERE_TEXT}\n${FOOD_TEXT} (It's an artifact with "{2}, {T}, Sacrifice this token: You gain 3 life.")\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 1, who: "each-player" },
          // Each chooses in turn order, then the lands enter together (Show and Tell).
          {
            kind: "each-player-may",
            who: "each-player",
            options: [{ putFromHand: { type: "land" }, text: "Put a land card from your hand onto the battlefield" }],
          },
        ],
      },
      resolve: null,
      text: HERE_TEXT,
    },
    {
      trigger: { on: "tapped-for-mana", who: "you-control", filter: { type: "land", notSupertype: "basic" } },
      targets: [],
      effect: { kind: "create-token", token: "Food Token", count: 1, who: "each-opponent" },
      resolve: null,
      text: FOOD_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "create-token",
        token: "0/0 Trample Worm Token",
        count: 1,
        thenCounters: { kind: "+1/+1", amount: { countOf: { subtype: "Food" } } },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
