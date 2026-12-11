import { defineCard } from "../define.js";
import { annihilator } from "../helpers.js";

// EDHREC rank 11852.
// "Outside the game" is the caster's sideboard (rule 400.11a). A Commander
// game uses none (903.5e), so there the {20} ability finds nothing to cast.

const SPAWN = 'Create two 0/1 colorless Eldrazi Spawn creature tokens. They have "Sacrifice this token: Add {C}."';
const CAST =
  "Cast any number of Eldrazi spells from among cards you own outside the game without paying their mana costs.";

export default defineCard({
  name: "Spawnsire of Ulamog",
  manaCost: "{10}",
  colors: [],
  types: ["creature"],
  subtypes: ["Eldrazi"],
  power: 7,
  toughness: 11,
  text: `Annihilator 1 (Whenever this creature attacks, defending player sacrifices a permanent of their choice.)\n{4}: ${SPAWN}\n{20}: ${CAST}`,
  triggered: [annihilator(1)],
  activated: [
    {
      cost: { mana: "{4}", tap: false },
      targets: [],
      effect: { kind: "create-token", token: "Eldrazi Spawn Token", count: 2 },
      resolve: null,
      text: `{4}: ${SPAWN}`,
    },
    {
      cost: { mana: "{20}", tap: false },
      targets: [],
      effect: {
        kind: "cast-now",
        from: "outside-the-game",
        spell: { subtype: "Eldrazi" },
        repeat: true,
        free: true,
      },
      resolve: null,
      text: `{20}: ${CAST}`,
    },
  ],
});
