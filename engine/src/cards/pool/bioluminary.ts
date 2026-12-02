import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Bioluminary",
  manaCost: "{2}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Merfolk", "Performer"],
  power: 1,
  toughness: 3,
  text: "Whenever Bioluminary deals combat damage to a player, you get {TK}{TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "deals-combat-damage-to-player", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(2),
      text: "Whenever Bioluminary deals combat damage to a player, you get {TK}{TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
