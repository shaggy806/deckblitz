import { defineCard } from "../define.js";

// EDHREC rank 26296.
//
// The Prismatic Piper's `chooseColorAsCommander` (rule 903.4b): the colour is
// chosen as the deck is built, part of its colour identity and Faceless One's
// colour in every zone all game; in the 99 it chooses none and stays
// colourless. It both has Choose a Background and is a legendary Background
// itself (its ruling), so it pairs with a Choose a Background commander or
// with a Background — `pairingProblem` reads both from the type line and the
// `pairing`, and still allows only two commanders.
export default defineCard({
  name: "Faceless One",
  manaCost: "{5}",
  colors: [],
  supertypes: ["legendary"],
  types: ["enchantment", "creature"],
  subtypes: ["Background"],
  power: 3,
  toughness: 3,
  chooseColorAsCommander: true,
  pairing: { kind: "choose-a-background" },
  text: "If Faceless One is your commander, choose a color before the game begins. Faceless One is the chosen color.\nChoose a Background (You can have a Background as a second commander.)",
});
