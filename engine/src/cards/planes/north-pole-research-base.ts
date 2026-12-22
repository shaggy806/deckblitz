import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. "When you do" is a reflexive ability (rule 603.12): its target is
// chosen as it goes on the stack, once the Alien has been made.

const UPKEEP_TEXT = "At the beginning of your upkeep, target opponent draws a card and creates a Treasure token.";
const STUN_TEXT = "When you do, tap target nontoken creature an opponent controls. Put a stun counter on it.";
const CHAOS_TEXT = `Whenever chaos ensues, create a 2/2 white Alien creature token. ${STUN_TEXT}`;

export default defineCard({
  name: "North Pole Research Base",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${UPKEEP_TEXT}\n${CHAOS_TEXT} (If a permanent with a stun counter would become untapped, remove one from it instead.)`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: ["opponent"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 1, target: 0 },
          { kind: "create-token", token: "Treasure Token", count: 1, who: "target-controller" },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "create-token", token: "Alien Token (Adipose Offspring)", count: 1 },
          {
            kind: "conditional",
            condition: { kind: "this-way", what: "created", filter: { subtype: "Alien" } },
            then: {
              kind: "reflexive-trigger",
              targets: [{ kind: "permanent", whose: "opponent", filter: { type: "creature", token: false } }],
              effect: {
                kind: "sequence",
                effects: [
                  { kind: "tap", target: 0 },
                  { kind: "add-counter", target: 0, counter: "stun", amount: 1 },
                ],
              },
              text: STUN_TEXT,
            },
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
