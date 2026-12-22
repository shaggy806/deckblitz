import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. The ability goes to the noncreature artifacts you control as the chaos
// ability resolves (rule 611.2c), and each keeps it until your next turn.

const DAMAGE_TEXT =
  "Whenever one or more creatures you control deal combat damage to a player, create a Treasure token.";
const FLIP_TEXT =
  "{T}, Sacrifice this artifact: Flip a coin. If you win the flip, this artifact deals 3 damage to any target.";
const CHAOS_TEXT = `Whenever chaos ensues, until your next turn, noncreature artifacts you control gain "${FLIP_TEXT}"`;

export default defineCard({
  name: "Kerblam! Warehouse",
  colors: [],
  types: ["plane"],
  subtypes: ["Kandoka"],
  text: `${DAMAGE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "deals-damage-batch", who: "you-control", filter: { type: "creature" }, combat: true },
      targets: [],
      effect: { kind: "create-token", token: "Treasure Token", count: 1 },
      resolve: null,
      text: DAMAGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-activated-all",
        filter: { type: "artifact", notTypes: ["creature"], controlledBy: "you" },
        ability: {
          cost: { mana: null, tap: true, sacrifice: "self" },
          targets: ["any-target"],
          effect: { kind: "flip-coin", won: { kind: "damage", amount: 3, target: 0 } },
          resolve: null,
          text: FLIP_TEXT,
        },
        duration: "until-your-next-turn",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
