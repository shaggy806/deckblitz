import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Glitterflitter",
  manaCost: "{2}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Faerie", "Performer"],
  power: 2,
  toughness: 2,
  keywords: ["flying"],
  text: "Flying\nWhen Glitterflitter enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(1),
      text: "When Glitterflitter enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
