import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Minotaur de Force",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Minotaur", "Performer"],
  power: 2,
  toughness: 1,
  keywords: ["haste"],
  text: "Haste\nWhen this creature enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(1),
      text: "When this creature enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
