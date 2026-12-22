import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// HOP.

const UNEARTH_TEXT =
  "Blue, black, and/or red creature cards in your graveyard have unearth. The unearth cost is equal to the card's mana cost. (Pay the card's mana cost: Return it to the battlefield. The creature gains haste. Exile it at the beginning of the next end step or if it would leave the battlefield. Unearth only as a sorcery.)";
const CHAOS_TEXT = "Whenever chaos ensues, put target creature card from a graveyard onto the battlefield under your control.";

export default defineCard({
  name: "Grixis",
  colors: [],
  types: ["plane"],
  subtypes: ["Alara"],
  text: `${UNEARTH_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      grantsToGraveyard: {
        filter: { type: "creature", anyOf: [{ colors: ["U"] }, { colors: ["B"] }, { colors: ["R"] }] },
        keywords: [{ keyword: "unearth" }],
      },
      text: UNEARTH_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "card-in-graveyard", filter: { type: "creature" } }],
      effect: { kind: "put-onto-battlefield", target: 0, underYourControl: true },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
