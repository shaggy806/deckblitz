import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// ounk (a playtest plane). Every player's crimes count (rule 700.13), once for
// each spell or ability that commits one, and the player who committed it is
// the one asked. Tarnation's own damage aimed at an opponent, or at anything
// they control, is a crime of the planar controller's, who controls it.

const CRIME_TEXT = "Whenever a player commits a crime, they may draw a card.";
const CHAOS_TEXT = "Whenever chaos ensues, Tarnation deals 1 damage to any target.";

export default defineCard({
  name: "Tarnation",
  colors: [],
  types: ["plane"],
  subtypes: ["Thunder Junction"],
  text: `${CRIME_TEXT} (Targeting opponents, anything they control, and/or cards in their graveyards is a crime.)\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "commits-crime", who: "any" },
      targets: [],
      effect: { kind: "each-player-may", who: "trigger-player", prompt: "Draw a card?", effect: { kind: "draw", amount: 1 } },
      resolve: null,
      text: CRIME_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["any-target"],
      effect: { kind: "damage", amount: 1, target: 0 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
