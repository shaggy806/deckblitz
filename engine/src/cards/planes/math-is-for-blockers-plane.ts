import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC. The return is Noctis, Heir Apparent's: a delayed ability at its
// owner's next declare attackers step, never the one under way, resolving
// once that player has declared attackers, even none. The creature was never
// declared as an attacker (rule 508.4), so this doesn't trigger again as it
// comes back, and its controller chooses what it attacks.

const ATTACK_TEXT =
  "Whenever a nontoken creature attacks, exile it. Return it to the battlefield under its owner's control tapped and attacking at the beginning of that player's next declare attackers step.";
const CHAOS_TEXT = "Whenever chaos ensues, goad target creature.";

export default defineCard({
  name: "Math is for Blockers (Plane)",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text:
    `${ATTACK_TEXT}\n` +
    `${CHAOS_TEXT} (Until your next turn, It attacks each combat if able and attacks a player other than you if able.)`,
  triggered: [
    {
      trigger: { on: "attacks", who: "any", filter: { token: false } },
      targets: [],
      effect: {
        kind: "flicker",
        target: "trigger-object",
        returnAt: { step: "declare-attackers", whose: "you" },
        returnOnOwnersTurn: true,
        tapped: true,
        attacking: "choose",
        returnText: "Return the exiled card to the battlefield under its owner's control tapped and attacking.",
      },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "goad", target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
