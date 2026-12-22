import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. No mana ability (605.1b — it doesn't trigger off mana): the {R} is
// added as the ability resolves off the stack, and is lost with the phase
// (106.4). Its charge counters sit on it in the command zone, as Naar Isle's
// flame counters do.

const CHARGE_TEXT =
  "When you planeswalk to Kilnspire District and at the beginning of your first main phase, put a charge counter on Kilnspire District, then add {R} for each charge counter on it.";
const CHAOS_TEXT = "Whenever chaos ensues, you may pay {X}. If you do, Kilnspire District deals X damage to any target.";

const CHARGE = {
  kind: "sequence",
  effects: [
    { kind: "add-counter", target: "source", counter: "charge", amount: 1 },
    { kind: "add-mana", mana: "R", amount: { countersOn: "source", counter: "charge" } },
  ],
} as const;

export default defineCard({
  name: "Kilnspire District",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${CHARGE_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: CHARGE,
      resolve: null,
      text: CHARGE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "precombat-main", who: "you" },
      targets: [],
      effect: CHARGE,
      resolve: null,
      text: CHARGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["any-target"],
      effect: {
        kind: "may",
        prompt: "Pay {X} to deal X damage?",
        cost: "{X}",
        effect: { kind: "damage", amount: "x", target: 0 },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
