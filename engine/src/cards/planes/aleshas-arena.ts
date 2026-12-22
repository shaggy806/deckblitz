import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "When you planeswalk here" is "when you planeswalk to
// Alesha's Arena".

const MILL_TEXT = "When you planeswalk here and at the beginning of your upkeep, You may mill three cards.";
const ATTACK_TEXT =
  "Whenever you attack, return target creature card with power 2 or less from your graveyard to the battlefield tapped and attacking.";
const CHAOS_TEXT =
  "Whenever chaos ensues, put three +1/+1 counters on target creature you control. It gains first strike until end of turn.";

const MILL = {
  kind: "may",
  prompt: "Mill three cards?",
  effect: { kind: "mill", target: "you", amount: 3 },
} as const;

export default defineCard({
  name: "Alesha's Arena",
  colors: [],
  types: ["plane"],
  subtypes: ["Tarkir"],
  text: `${MILL_TEXT}\n${ATTACK_TEXT}\n${CHAOS_TEXT}`,
  // The first ability has two trigger events, so it is two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: MILL,
      resolve: null,
      text: MILL_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: MILL,
      resolve: null,
      text: MILL_TEXT,
    },
    // You choose which player, planeswalker or battle it's attacking as it
    // enters (rule 508.4).
    {
      trigger: { on: "attack-with", who: "you", atLeast: 1 },
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature", power: { op: "lte", n: 2 } } }],
      effect: { kind: "put-onto-battlefield", target: 0, enterTapped: true, attacking: "choose" },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature-you-control"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: 0, counter: "+1/+1", amount: 3 },
          { kind: "grant-keyword", target: 0, keyword: "first-strike", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
