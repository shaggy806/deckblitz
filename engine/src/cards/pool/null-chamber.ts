import { defineCard } from "../define.js";

// Its controller picks which opponent (among two or more), then the two name
// a card in APNAP order (rule 101.4): `chooseCardNameOnEnter`'s
// `alsoAnOpponent`. Both names are its `chosenNames`, and each statics'
// `chosenName` filter matches either. Every player is bound, its controller
// included.

const NAME = "As this enchantment enters, you and an opponent each choose a card name other than a basic land card name.";
const LOCK = "Spells with the chosen names can't be cast and lands with the chosen names can't be played.";

export default defineCard({
  name: "Null Chamber",
  manaCost: "{3}{W}",
  colors: ["W"],
  types: ["enchantment"],
  supertypes: ["world"],
  text: `${NAME}\n${LOCK}`,
  chooseCardNameOnEnter: { filter: { notBasicLand: true }, alsoAnOpponent: true },
  static: [
    {
      affects: { scope: "self" },
      prohibits: [
        { act: "cast", who: "each-player", filter: { chosenName: true } },
        { act: "play-land", who: "each-player", filter: { chosenName: true } },
      ],
      text: LOCK,
    },
  ],
});
