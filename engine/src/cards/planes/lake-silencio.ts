import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Split second on every spell while the plane is face up: planeswalk away
// while one is on the stack and it has none (the ruling).

const SPLIT_SECOND_TEXT =
  "Still Point in Time — All spells have split second. (As long as a spell with split second is on the stack, players can't cast spells or activate abilities that aren't mana abilities.)";
const CHAOS_TEXT =
  "Whenever chaos ensues, Lake Silencio deals 6 damage to target creature an opponent controls. If a creature dealt damage this way would die this turn, exile it instead.";

export default defineCard({
  name: "Lake Silencio",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${SPLIT_SECOND_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToSpells: { allSpells: true, splitSecond: true },
      text: SPLIT_SECOND_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: ["creature-an-opponent-controls"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "damage", amount: 6, target: 0 },
          { kind: "exile-if-dies-this-turn", dealtDamageThisWay: "creature" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
