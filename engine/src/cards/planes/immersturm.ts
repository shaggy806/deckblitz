import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Pandemonium's trigger: the entering creature's controller chooses the
// target as the ability is put on the stack, and whether the damage is dealt
// as it resolves.

const DAMAGE_TEXT =
  "Whenever a creature enters, that creature's controller may have it deal damage equal to its power to any target of their choice.";
const CHAOS_TEXT =
  "Whenever chaos ensues, exile target creature, then return it to the battlefield under its owner's control.";

export default defineCard({
  name: "Immersturm",
  colors: [],
  types: ["plane"],
  subtypes: ["Valla"],
  text: `${DAMAGE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "any", filter: { type: "creature" } },
      targetsChosenBy: "trigger-object-controller",
      targets: ["any-target"],
      effect: {
        kind: "each-player-may",
        who: "trigger-controller",
        prompt: "Have the creature deal damage equal to its power to the chosen target?",
        effect: { kind: "damage", amount: { powerOf: "trigger-object" }, target: 0, from: "trigger-object" },
      },
      resolve: null,
      text: DAMAGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "flicker", target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
