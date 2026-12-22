import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The Daleks are Furygale Flocking's: one for each opponent, made in one
// event, each required to attack that opponent this turn if able (rule
// 508.1d). "Those tokens gain haste" has no duration, but isn't copiable.

const ATTACK_TEXT = "Whenever you attack, target opponent loses X life, where X is the number of artifacts you control.";
const CHAOS_TEXT =
  "Whenever chaos ensues, for each opponent, you create a 3/3 black Dalek artifact creature token with menace that attacks that opponent this turn if able. Those tokens gain haste. Sacrifice them at the beginning of the next end step.";

export default defineCard({
  name: "City of the Daleks",
  colors: [],
  types: ["plane"],
  subtypes: ["Skaro"],
  text: `${ATTACK_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "attack-with", who: "you", atLeast: 1 },
      targets: ["opponent"],
      effect: { kind: "lose-life", amount: { countOf: { type: "artifact", controlledBy: "you" } }, target: 0 },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-opponent",
        simultaneous: true,
        effect: {
          kind: "create-token",
          token: "Dalek Token",
          count: 1,
          attacksThisTurn: { at: "that-player" },
          gainKeywords: ["haste"],
          sacrificeAtEndStep: true,
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
