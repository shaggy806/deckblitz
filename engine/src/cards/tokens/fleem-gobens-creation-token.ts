import { defineCard } from "../define.js";

// Fleem-for-All's Fleem, Goben's Creation, a token made by name alone, so with all the
// characteristics of the card of that name (rule 111.11): the face the pool plays as Green
// Goblin (Norman Osborn's back face, printed as Fleem, Goben's Creation in Through the
// Omenpaths). The two names are interchangeable (201.3a), and `tokenName` is the one that
// card goes by here, so an effect that asks for Fleem, or the "legend rule", finds either.
const COST_TEXT = "Spells you cast from your graveyard cost {2} less to cast.";
const FORMULA_TEXT =
  "Goblin Formula — Each nonland card in your graveyard has mayhem. The mayhem cost is equal to its mana cost.";

export default defineCard({
  name: "Fleem, Goben's Creation Token",
  tokenName: "Green Goblin",
  art: "https://cards.scryfall.io/art_crop/back/d/a/da13a060-36ee-41e9-bab1-af8ddcc893b8.jpg",
  manaCost: "{1}{U}{B}{R}",
  colors: ["U", "B", "R"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Goblin", "Human", "Villain"],
  power: 3,
  toughness: 3,
  keywords: ["flying", "menace"],
  text: `Flying, menace\n${COST_TEXT}\n${FORMULA_TEXT} (You may cast a card from your graveyard for its mayhem cost if you discarded it this turn. Timing rules still apply.)`,
  static: [
    {
      // Generic mana only (the ruling); it allows no cast by itself.
      affects: { scope: "self" },
      costModification: { applies: {}, reduceGeneric: 2, when: { caster: "you", castFrom: "graveyard" } },
      text: COST_TEXT,
    },
    {
      affects: { scope: "self" },
      grantsToGraveyard: { filter: { notTypes: ["land"] }, mayhem: { cost: "mana-cost" } },
      text: FORMULA_TEXT,
    },
  ],
});
