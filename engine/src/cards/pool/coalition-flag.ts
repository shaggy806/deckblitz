import { defineCard } from "../define.js";

// The enchanted creature a Flagbearer (layer 4): "is a Flagbearer" without "in
// addition to its other types" sets its creature types (rule 205.1a, as
// Goddric's "is a Dragon"), so it's a Flagbearer alone. And the Flagbearer
// rule on the Aura itself (`opponentsMustTarget`, rule 601.2c): its
// controller's opponents must target a Flagbearer — any on the battlefield —
// if able. Should the Aura come to a creature it doesn't control, it goes to
// the graveyard (704.5m, the Gatherer ruling), as every "enchant creature
// you control" Aura does.

const FLAGBEARER = "Enchanted creature is a Flagbearer.";
const RULE =
  "While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least one Flagbearer on the battlefield if able.";

export default defineCard({
  name: "Coalition Flag",
  manaCost: "{W}",
  colors: ["W"],
  types: ["enchantment"],
  subtypes: ["Aura"],
  text: `Enchant creature you control\n${FLAGBEARER}\n${RULE}`,
  targets: ["creature-you-control"],
  static: [
    { affects: { scope: "attached" }, setSubtypes: ["Flagbearer"], text: FLAGBEARER },
    { affects: { scope: "self" }, opponentsMustTarget: { subtype: "Flagbearer" }, text: RULE },
  ],
});
