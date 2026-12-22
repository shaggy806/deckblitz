import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. "Cycling 2" is cycling {2}. Each upkeep is the planar controller's own
// (rule 901.6), so "you" loots on every turn. X is read as the chaos ability
// resolves and stays (rule 608.2h).

const LOOT_TEXT = "When you planeswalk here and at the beginning of each upkeep, you may draw a card. If you do, discard a card.";
const CYCLING_TEXT = "Cards in each player's hand have cycling 2.";
const CHAOS_TEXT =
  "Whenever chaos ensues, creatures you control get +X/+X until end of turn, where X is the number of cards you've drawn this turn.";

const LOOT = {
  kind: "may",
  prompt: "Draw a card, then discard a card?",
  effect: { kind: "draw", amount: 1 },
  then: { kind: "discard", target: "you", amount: 1 },
} as const;

const X = { turnStat: "cards-drawn", who: "you" } as const;

export default defineCard({
  name: "Overstuffed Bicycle Rack",
  colors: [],
  types: ["plane"],
  subtypes: ["Amsterdam"],
  text: `${LOOT_TEXT}\n${CYCLING_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToHand: { filter: {}, eachPlayer: true, keywordValues: [{ keyword: "cycling", cost: "{2}" }] },
      text: CYCLING_TEXT,
    },
  ],
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: LOOT,
      resolve: null,
      text: LOOT_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "any" },
      targets: [],
      effect: LOOT,
      resolve: null,
      text: LOOT_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "modify-pt-all",
        filter: { type: "creature", controlledBy: "you" },
        power: X,
        toughness: X,
        duration: "end-of-turn",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
