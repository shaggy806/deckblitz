import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. The type is added in layer 4 (rule 613.1d) for every player's nontoken
// creatures, so one entering is an enchantment entering. The chaos ability uses
// the stack: it isn't a mana ability (rule 605.1b needs one that triggers from
// mana being made). The colour is chosen, then the devotion to it counted.

const TYPE_TEXT = "Nontoken creatures are enchantments in addition to their other types.";
const CONSTELLATION_TEXT = "Constellation — Whenever an enchantment you control enters, you gain 1 life.";
const CHAOS_TEXT =
  "Whenever chaos ensues, choose a color. Add an amount of mana of that color equal to your devotion to that color.";

export default defineCard({
  name: "Nyx",
  colors: [],
  types: ["plane"],
  subtypes: ["Theros"],
  text: `${TYPE_TEXT}\n${CONSTELLATION_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", token: false } },
      addTypes: ["enchantment"],
      text: TYPE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "enchantment" } },
      targets: [],
      effect: { kind: "gain-life", amount: 1 },
      resolve: null,
      text: CONSTELLATION_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "add-mana", mana: "any-color", amount: { devotionTo: "that-color" } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
