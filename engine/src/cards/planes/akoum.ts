import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Every player's flash for enchantments is Vernal Equinox's static,
// read off the command zone by `castsAsThoughFlash` (rule 901.7); "target
// creature that isn't enchanted" is a permanent target with
// `enchanted: false`.

export default defineCard({
  name: "Akoum",
  colors: [],
  types: ["plane"],
  subtypes: ["Zendikar"],
  text: "Players may cast enchantment spells as though they had flash.\nWhenever chaos ensues, destroy target creature that isn't enchanted.",
  static: [
    {
      affects: { scope: "self" },
      castAsThoughFlash: { type: "enchantment" },
      castAsThoughFlashAnyPlayer: true,
      text: "Players may cast enchantment spells as though they had flash.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", filter: { type: "creature", enchanted: false } }],
      effect: { kind: "destroy", target: 0 },
      resolve: null,
      text: "Whenever chaos ensues, destroy target creature that isn't enchanted.",
    },
  ],
});
