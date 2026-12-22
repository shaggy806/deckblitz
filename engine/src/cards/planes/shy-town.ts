import type { TargetSpec } from "../../target.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. "Whenever you planeswalk here and whenever chaos
// ensues" is one ability with two trigger events, as two triggers. "Becomes a
// Coward" states no duration, so it lasts (rule 611.2a), the shy counter still
// on it or not.

const SHY_TEXT =
  "Whenever you planeswalk here and whenever chaos ensues, for each opponent, put a shy counter on up to one target creature they control. That creature becomes a Coward in addition to its other types.";
const WARRIOR_TEXT =
  'At the beginning of your upkeep, create a 2/2 red Warrior creature token with haste and "Cowards can\'t block Warriors."';

const oneOf = (seat: number): TargetSpec => ({
  kind: "optional",
  of: { kind: "permanent", whose: { seat }, filter: { type: "creature" } },
});

const SHY = {
  targets: [oneOf(1), oneOf(2), oneOf(3)],
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "sequence",
        together: true,
        effects: [
          { kind: "add-counter", target: 0, counter: "shy", amount: 1 },
          { kind: "add-counter", target: 1, counter: "shy", amount: 1 },
          { kind: "add-counter", target: 2, counter: "shy", amount: 1 },
        ],
      },
      { kind: "become", target: 0, addSubtypes: ["Coward"], duration: "permanent" },
      { kind: "become", target: 1, addSubtypes: ["Coward"], duration: "permanent" },
      { kind: "become", target: 2, addSubtypes: ["Coward"], duration: "permanent" },
    ],
  },
  resolve: null,
  text: SHY_TEXT,
} as const;

export default defineCard({
  name: "Shy Town",
  colors: [],
  types: ["plane"],
  subtypes: ["Chicago"],
  text: `${SHY_TEXT}\n${WARRIOR_TEXT}`,
  triggered: [
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...SHY },
    { trigger: CHAOS, ...SHY },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "create-token", token: "Warrior Token (Shy Town)", count: 1 },
      resolve: null,
      text: WARRIOR_TEXT,
    },
  ],
});
