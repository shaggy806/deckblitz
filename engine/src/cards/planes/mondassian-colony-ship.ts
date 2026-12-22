import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Any player's attacking creature, counted among the other creatures *its*
// controller controls as the ability resolves. The chaos ability is Cyber
// Conversion's: a double-faced permanent isn't turned face down (rule 712.16).

const ATTACK_TEXT =
  "Whenever a creature attacks, it gets +1/+1 until end of turn for each other creature its controller controls that shares a creature type with it.";
const CHAOS_TEXT = "Whenever chaos ensues, turn target creature face down. It becomes a 2/2 Cyberman artifact creature.";

const KIN = {
  countOf: { type: "creature", controlledBy: "you", sharesCreatureTypeWith: "trigger-object" },
  forPlayer: { controllerOf: "trigger-object" },
  excludeTriggerObject: true,
} as const;

export default defineCard({
  name: "Mondassian Colony Ship",
  colors: [],
  types: ["plane"],
  subtypes: ["Spacecraft"],
  text: `${ATTACK_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "attacks", who: "any", filter: { type: "creature" } },
      targets: [],
      effect: { kind: "modify-pt", target: "trigger-object", power: KIN, toughness: KIN, duration: "end-of-turn" },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "turn-face-down", target: 0, as: "2/2 Cyberman artifact creature" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
