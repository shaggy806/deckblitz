import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";
import { CHOSEN_COLOR } from "../../effects.js";

// WHO. The color is chosen as the chaos ability resolves, its target already
// picked; "another creature" is any but that target, and there's no target
// but that one, so an illegal one leaves nothing to sacrifice either (608.2b).

const UPKEEP_TEXT =
  "At the beginning of your upkeep, exile the top card of your library. You lose life equal to its mana value. You may play that card this turn.";
const CHAOS_TEXT =
  "Praise Him — Whenever chaos ensues, choose a color. Put X +1/+1 counters on target creature you control, where X is your devotion to that color. Then sacrifice another creature.";

export default defineCard({
  name: "Hotel of Fears",
  colors: [],
  types: ["plane"],
  subtypes: ["Spacecraft"],
  text: `${UPKEEP_TEXT}\n${CHAOS_TEXT} (Your devotion to a color is the number of mana symbols of that color in the mana costs of permanents you control.)`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "impulse-exile", amount: 1, duration: "end-of-turn", play: true },
          { kind: "lose-life", amount: { aggregate: "sum", of: "mana-value", filter: {}, in: { thisWay: "exiled" } }, who: "you" },
        ],
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["creature-you-control"],
      effect: {
        kind: "choose-value",
        value: "color",
        then: {
          kind: "sequence",
          effects: [
            { kind: "add-counter", target: 0, counter: "+1/+1", amount: { devotionTo: CHOSEN_COLOR } },
            { kind: "sacrifice", who: "you", filter: { type: "creature" }, count: 1, exceptTarget: 0 },
          ],
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
