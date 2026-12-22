import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// HOP.

const REVEAL_TEXT = "Players reveal each card they draw.";
const LAND_TEXT = "Whenever a player draws a land card, that player gains 3 life.";
const NONLAND_TEXT = "Whenever a player draws a nonland card, that player loses 3 life.";
const CHAOS_TEXT = "Whenever chaos ensues, put target permanent on top of its owner's library.";

export default defineCard({
  name: "Sea of Sand",
  colors: [],
  types: ["plane"],
  subtypes: ["Rabiah"],
  text: `${REVEAL_TEXT}\n${LAND_TEXT}\n${NONLAND_TEXT}\n${CHAOS_TEXT}`,
  static: [{ affects: { scope: "self" }, revealsDraws: "each-player", text: REVEAL_TEXT }],
  triggered: [
    {
      trigger: { on: "draws", who: "any", filter: { type: "land" } },
      targets: [],
      effect: { kind: "gain-life", amount: 3, who: "trigger-controller" },
      resolve: null,
      text: LAND_TEXT,
    },
    {
      trigger: { on: "draws", who: "any", filter: { notTypes: ["land"] } },
      targets: [],
      effect: { kind: "lose-life", amount: 3, who: "trigger-controller" },
      resolve: null,
      text: NONLAND_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["permanent"],
      effect: { kind: "put-on-library", target: 0, position: "top" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
