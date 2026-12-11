import { defineCard } from "../define.js";

// EDHREC rank 22651.

export default defineCard({
  name: "Tecton, Malignant Ruin",
  manaCost: "{6}{B}{B}",
  colors: ["B"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Elemental", "Kraken"],
  power: 5,
  toughness: 5,
  keywords: ["menace", "deathtouch"],
  // Fathomless descent: a permanent card is one that isn't an instant or a
  // sorcery (rule 110.4a), as Souls of the Lost counts them.
  selfCostReduction: {
    condition: { kind: "controls", filter: {}, atLeast: 0 },
    reduceGeneric: { countInGraveyard: { ownedBy: "you", notTypes: ["instant", "sorcery"] } },
  },
  text: "Fathomless descent — This spell costs {1} less to cast for each permanent card in your graveyard.\nMenace, deathtouch\nWhenever you sacrifice another permanent, draw a card.",
  triggered: [
    {
      trigger: { on: "sacrifice", who: "you", otherOnly: true },
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text: "Whenever you sacrifice another permanent, draw a card.",
    },
  ],
});
