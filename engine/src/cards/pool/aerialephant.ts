import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Aerialephant",
  manaCost: "{3}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Elephant", "Performer"],
  power: 3,
  toughness: 2,
  keywords: ["flying"],
  text: "Flying\nWhen Aerialephant enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(1),
      text: "When Aerialephant enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
