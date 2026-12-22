import type { TriggeredAbility } from "../../abilities.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Every player's creatures have exalted (rule 702.83a), each instance its
// own trigger (702.83b) watching the attack of a creature *its* controller
// controls: the plane's controller has no part in it. The divinity counter's
// effect lasts while the counter does (rule 611.2b), Bant still face up or not.

const EXALTED_TEXT =
  "All creatures have exalted. (Whenever a creature attacks alone, it gets +1/+1 until end of turn for each instance of exalted among permanents its controller controls.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, put a divinity counter on target green, white, or blue creature. That creature has indestructible for as long as it has a divinity counter on it.";

const EXALTED: TriggeredAbility = {
  trigger: { on: "attacks-alone", who: "you-control" },
  targets: [],
  effect: { kind: "modify-pt", target: "trigger-object", power: 1, toughness: 1, duration: "end-of-turn" },
  resolve: null,
  text: "Exalted (Whenever a creature you control attacks alone, that creature gets +1/+1 until end of turn.)",
};

export default defineCard({
  name: "Bant",
  colors: [],
  types: ["plane"],
  subtypes: ["Alara"],
  text: `${EXALTED_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "all-creatures" },
      grantsTriggered: [EXALTED],
      text: EXALTED_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [
        {
          kind: "permanent",
          filter: { type: "creature", anyOf: [{ colors: ["G"] }, { colors: ["W"] }, { colors: ["U"] }] },
        },
      ],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: 0, counter: "divinity", amount: 1 },
          { kind: "grant-keyword", target: 0, keyword: "indestructible", duration: { whileCounter: "divinity" } },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
