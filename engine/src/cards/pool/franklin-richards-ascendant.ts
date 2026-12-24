import { defineCard } from "../define.js";

// EDHREC rank 14326. Marvel Super Heroes Commander.
//
// The intervening-if is H.E.R.B.I.E.'s `cast-this-turn` over noncreature
// spells, each read as it was cast.
const TEXT =
  "At the beginning of combat on your turn, if you've cast a noncreature spell this turn, discover 6. (Exile cards from the top of your library until you exile a nonland card with mana value 6 or less. Cast it without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order.)";

export default defineCard({
  name: "Franklin Richards, Ascendant",
  manaCost: "{5}{R}",
  colors: ["R"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Mutant", "Hero"],
  power: 6,
  toughness: 6,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "you" },
      condition: { kind: "cast-this-turn", filter: { notTypes: ["creature"] } },
      targets: [],
      effect: { kind: "discover", amount: 6 },
      resolve: null,
      text: TEXT,
    },
  ],
});
