import { defineCard } from "../define.js";

// EDHREC rank 29901. Kaldheim.
//
// "With the same name as a card in your graveyard" is `sameNameWith: {
// graveyard: { ownedBy: "you" } }`, bound to those names as the search
// resolves (rule 201.2a: one name in common is enough). With no such card in
// the library, or none in the graveyard, nothing is found, and the library
// is still shuffled (rule 701.23). The reduction is {1} however many Giants
// and Wizards you control (the ruling).

const COST = "This spell costs {1} less to cast if you control a Giant or a Wizard.";
const ENTERS =
  "When this creature enters, search your library for an instant or sorcery card with the same name as a card in your graveyard, reveal it, put it into your hand, then shuffle.";

export default defineCard({
  name: "Frostpyre Arcanist",
  manaCost: "{4}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Giant", "Wizard"],
  power: 2,
  toughness: 5,
  text: `${COST}\n${ENTERS}`,
  selfCostReduction: {
    condition: { kind: "controls", filter: { subtypes: ["Giant", "Wizard"] }, atLeast: 1 },
    reduceGeneric: 1,
  },
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      effect: {
        kind: "search-library",
        filter: { typesAnyOf: ["instant", "sorcery"], sameNameWith: { graveyard: { ownedBy: "you" } } },
        destination: "hand",
        min: 0,
        max: 1,
        reveal: true,
      },
      resolve: null,
      text: ENTERS,
    },
  ],
});
