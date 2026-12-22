import { defineCard } from "../define.js";

const CHOICE_TEXT = "Sacrifice this enchantment: Choose one - Planeswalk; or chaos ensues. Activate only as a sorcery.";

/** Colorless Omenpath enchantment — the playtest plane Clash Me Outside's
 * token. Its mode is chosen as it's activated (rule 602.2b); at sorcery speed
 * its controller is the active player, and so the planar controller, whose
 * planeswalk it is (rule 701.31a). */
export default defineCard({
  name: "Omenpath Token (Planeswalk or Chaos)",
  colors: [],
  types: ["enchantment"],
  subtypes: ["Omenpath"],
  text: CHOICE_TEXT,
  activated: [
    {
      cost: { mana: null, tap: false, sacrifice: "self" },
      targets: [],
      sorcerySpeed: true,
      effect: {
        kind: "modal",
        announced: true,
        minModes: 1,
        maxModes: 1,
        modes: [
          { text: "Planeswalk.", effect: { kind: "planeswalk" } },
          { text: "Chaos ensues.", effect: { kind: "chaos-ensues" } },
        ],
      },
      resolve: null,
      text: CHOICE_TEXT,
    },
  ],
});
