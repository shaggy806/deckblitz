import { defineCard } from "../define.js";

// EDHREC rank 32152. Training Drone's shape: the restriction holds while no
// creature you control is paired with it (`pairedWithSource`) and has
// soulbond now (`hasKeyword: "soulbond"`, its abilities as they are — a
// partner that lost soulbond stays paired, and this still can't attack or
// block: the ruling). Checked as attackers and blockers are declared only
// (rules 508.1c, 509.1b), so becoming unpaired later removes nothing from
// combat.

const TEXT = "This creature can't attack or block unless it's paired with a creature with soulbond.";

export default defineCard({
  name: "Flowering Lumberknot",
  manaCost: "{3}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Treefolk"],
  power: 5,
  toughness: 5,
  text: TEXT,
  static: [
    {
      affects: { scope: "self" },
      condition: {
        kind: "not",
        of: { kind: "controls", filter: { pairedWithSource: true, hasKeyword: "soulbond" }, atLeast: 1 },
      },
      restrictions: ["cant-attack", "cant-block"],
      text: TEXT,
    },
  ],
});
