import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Historic is artifact, legendary or Saga (rule 700.6).

const HISTORIC = { anyOf: [{ type: "artifact" }, { supertype: "legendary" }, { subtype: "Saga" }] } as const;
const ATTACK_TEXT = "Whenever a historic creature you control attacks, it gets +2/+2 until end of turn.";
const CHAOS_TEXT =
  "Whenever chaos ensues, reveal cards from the top of your library until you reveal a historic card. Put that card into your hand and the rest on the bottom of your library in a random order.";

export default defineCard({
  name: "New Argive",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: `${ATTACK_TEXT} (Artifacts, legendaries, and Sagas are historic.)\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "attacks", who: "you-control", filter: HISTORIC },
      targets: [],
      effect: { kind: "modify-pt", target: "trigger-object", power: 2, toughness: 2, duration: "end-of-turn" },
      resolve: null,
      text: ATTACK_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "reveal-until", filter: HISTORIC, put: "hand", rest: "bottom-random" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
