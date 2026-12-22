import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Ascend is the planar controller's while the plane is face up (rules
// 901.7, 702.131b), and the blessing is kept once had. The Treasure may be the
// tenth permanent: the blessing is had before the draw asks for it (Ocelot
// Pride's ruling). A permanent card is an artifact, battle, creature,
// enchantment, land or planeswalker card (rule 110.4).

const DAMAGE_TEXT =
  "Whenever one or more creatures you control deal combat damage to a player, create a Treasure token. Then draw a card if you have the city's blessing.";
const CHAOS_TEXT = "Whenever chaos ensues, you may put a permanent card from your hand onto the battlefield tapped.";

export default defineCard({
  name: "The Golden City of Orazca",
  colors: [],
  types: ["plane"],
  subtypes: ["Ixalan"],
  keywords: ["ascend"],
  text:
    "Ascend (If you control ten or more permanents, you get the city's blessing for the rest of the game.)\n" +
    `${DAMAGE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "deals-damage-batch", who: "you-control", filter: { type: "creature" }, combat: true },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "create-token", token: "Treasure Token", count: 1 },
          { kind: "conditional", condition: { kind: "citys-blessing" }, then: { kind: "draw", amount: 1 } },
        ],
      },
      resolve: null,
      text: DAMAGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "look-and-choose",
        zone: "hand",
        min: 0,
        max: 1,
        destination: "battlefield",
        enterTapped: true,
        leftover: "stay",
        filter: { typesAnyOf: ["artifact", "battle", "creature", "enchantment", "land", "planeswalker"] },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
