import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Stiltstrider",
  manaCost: "{3}{G}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Rhino", "Performer"],
  power: 5,
  toughness: 4,
  keywords: ["reach"],
  text: "Reach\nWhen Stiltstrider enters, you get {TK}{TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(2),
      text: "When Stiltstrider enters, you get {TK}{TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
