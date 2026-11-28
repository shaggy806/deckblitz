import { defineCard } from "../define.js";

// EDHREC rank 30792. The sacrifice is a replacement on how it enters (rule
// 614.12), made however it enters (the ruling), before it's on the
// battlefield — "any number" may be none, and then it's a 0/0. Its P/T is a
// characteristic-defining ability (rule 604.3) reading what it sacrificed this
// stint: 0 anywhere but the battlefield.
//
// Rulings:
//   - The Forests are sacrificed to define the power/toughness of this card right before it enters.
//     You have to do this sacrifice no matter how this card enters.

const ENTER = "As this creature enters, sacrifice any number of untapped Forests.";
const PT = "Wood Elemental's power and toughness are each equal to the number of Forests sacrificed as it entered.";

export default defineCard({
  name: "Wood Elemental",
  manaCost: "{3}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Elemental"],
  power: 0,
  toughness: 0,
  sacrificeOnEnter: { filter: { type: "land", subtype: "Forest", tapped: false } },
  text: `${ENTER}\n${PT}`,
  static: [
    {
      affects: { scope: "self" },
      setBasePtFromCount: { countOf: "sacrificed-as-entered", plusPower: 0, plusToughness: 0 },
      text: PT,
    },
  ],
});
