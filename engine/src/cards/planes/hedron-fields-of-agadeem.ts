import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

const RESTRICT_TEXT = "Creatures with power 7 or greater can't attack or block.";
const CHAOS_TEXT =
  "Whenever chaos ensues, create a 7/7 colorless Eldrazi creature token with annihilator 1. (Whenever it attacks, defending player sacrifices a permanent of their choice.)";

export default defineCard({
  name: "Hedron Fields of Agadeem",
  colors: [],
  types: ["plane"],
  subtypes: ["Zendikar"],
  text: `${RESTRICT_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", power: { op: "gte", n: 7 } } },
      restrictions: ["cant-attack", "cant-block"],
      text: RESTRICT_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "create-token", token: "7/7 Eldrazi Token (Annihilator 1)", count: 1 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
