import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC. X counts every roll you've made this turn, the one that brought chaos
// and any an effect had you make, whatever each came up.

const FOOD_TEXT = "Legendary Food tokens you control have hexproof and indestructible.";
const GIRI_TEXT =
  "When you planeswalk to this plane, create Li'l Giri, a legendary 1/1 colorless Food Warrior artifact creature token.";
const CHAOS_TEXT =
  "Whenever chaos ensues, put X +1/+1 counters on target legendary artifact creature you control, where X is the number of times you've rolled the planar die this turn.";

export default defineCard({
  name: "Li'l Giri Saves the Day",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text: `${FOOD_TEXT}\n${GIRI_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: {
        scope: "filter",
        filter: { subtype: "Food", supertype: "legendary", token: true, controlledBy: "you" },
      },
      grantKeywords: ["hexproof", "indestructible"],
      text: FOOD_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Li'l Giri", count: 1 },
      resolve: null,
      text: GIRI_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", whose: "you", filter: { types: ["artifact", "creature"], supertype: "legendary" } }],
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: { turnStat: "planar-die-rolls" } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
