import { defineCard } from "../define.js";
import { myriad } from "../helpers.js";

export default defineCard({
  name: "Tiamat's Fanatics",
  manaCost: "{4}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Dragon", "Warrior"],
  power: 4,
  toughness: 3,
  keywords: ["haste"],
  text: "Haste\nMyriad (Whenever this creature attacks, for each opponent other than defending player, you may create a token copy that's tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat.)",
  triggered: [
    myriad(),
  ],
});
