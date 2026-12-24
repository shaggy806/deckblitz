import { defineCard } from "../define.js";
import { myriad } from "../helpers.js";

export default defineCard({
  name: "Wyrm's Crossing Patrol",
  manaCost: "{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Human", "Soldier"],
  power: 1,
  toughness: 1,
  text: "Myriad (Whenever this creature attacks, for each opponent other than defending player, you may create a token copy that's tapped and attacking that player or a planeswalker they control. Exile the tokens at end of combat.)",
  triggered: [
    myriad(),
  ],
});
