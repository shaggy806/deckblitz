import { defineCard } from "../define.js";
import { provoke } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The creature stays a Cat after the plane is gone (rule 611.2a: an effect
// with no duration lasts until the end of the game). "All Cats" are every
// player's, those there as the chaos ability resolves (rule 611.2c), and
// provoke is each one's own trigger (rule 702.39a), its controller's choice.

const CAT_TEXT =
  "When you planeswalk to The Cheetah Planet and at the beginning of your upkeep, put two +1/+1 counters on target non-Cat creature you control. It becomes a Cat in addition to its other types.";
const CHAOS_TEXT =
  "Whenever chaos ensues, all Cats gain provoke until end of turn. (Whenever a Cat attacks, its controller may have target creature defending player controls untap and block it if able.)";

const CATNIP = {
  targets: [{ kind: "permanent", whose: "you", filter: { type: "creature", notSubtypes: ["Cat"] } }],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "add-counter", target: 0, counter: "+1/+1", amount: 2 },
      { kind: "become", target: 0, addSubtypes: ["Cat"], duration: "permanent" },
    ],
  },
  resolve: null,
  text: CAT_TEXT,
} as const;

export default defineCard({
  name: "The Cheetah Planet",
  colors: [],
  types: ["plane"],
  subtypes: ["Outside Mutter's Spiral"],
  text: `${CAT_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...CATNIP },
    { trigger: { on: "step-begins", step: "upkeep", who: "you" }, ...CATNIP },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "grant-triggered-all", filter: { subtype: "Cat" }, ability: provoke(), duration: "end-of-turn" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
