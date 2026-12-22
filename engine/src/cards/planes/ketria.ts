import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Which counter is chosen as the ability resolves, not as it goes on
// the stack: it isn't modal (700.2). The chaos ability is Illuna, Apex of
// Wishes' trigger: battlefield or hand once the card is seen, the others
// left in exile.

const COUNTER_TEXT =
  "When you planeswalk to Ketria and at the beginning of your upkeep, put your choice of a vigilance, menace, or trample counter on target creature you control.";
const CHAOS_TEXT =
  "Whenever chaos ensues, exile cards from the top of your library until you exile a nonland permanent card. Put that card onto the battlefield or into your hand.";

const COUNTER = {
  kind: "modal",
  minModes: 1,
  maxModes: 1,
  modes: [
    { text: "A vigilance counter", effect: { kind: "add-counter", target: 0, counter: "vigilance", amount: 1 } },
    { text: "A menace counter", effect: { kind: "add-counter", target: 0, counter: "menace", amount: 1 } },
    { text: "A trample counter", effect: { kind: "add-counter", target: 0, counter: "trample", amount: 1 } },
  ],
} as const;

export default defineCard({
  name: "Ketria",
  colors: [],
  types: ["plane"],
  subtypes: ["Ikoria"],
  text: `${COUNTER_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: ["creature-you-control"],
      effect: COUNTER,
      resolve: null,
      text: COUNTER_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: ["creature-you-control"],
      effect: COUNTER,
      resolve: null,
      text: COUNTER_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "reveal-until",
        filter: { typesAnyOf: ["artifact", "battle", "creature", "enchantment", "planeswalker"], notTypes: ["land"] },
        exile: true,
        then: {
          kind: "may",
          prompt: "Put that card onto the battlefield? (If you don't, it goes into your hand.)",
          effect: { kind: "put-onto-battlefield", target: 0 },
          else: { kind: "return-to-hand", target: 0, from: "exile" },
        },
        rest: "stay",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
