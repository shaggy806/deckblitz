import { defineCard } from "../define.js";
import { myriad } from "../helpers.js";

export default defineCard({
  name: "Tabaxi Toucaneers",
  manaCost: "{4}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Cat", "Ranger"],
  power: 3,
  toughness: 2,
  keywords: ["flying"],
  text: "Flying\nMyriad (Whenever this creature attacks, for each opponent other than defending player, you may create a token copy that's tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat.)",
  triggered: [
    myriad(),
  ],
});
