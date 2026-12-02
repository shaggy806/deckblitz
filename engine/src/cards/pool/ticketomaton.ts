import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Ticketomaton",
  manaCost: "{3}",
  colors: [],
  types: ["artifact", "creature"],
  subtypes: ["Robot"],
  power: 2,
  toughness: 2,
  text: "When Ticketomaton enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(1),
      text: "When Ticketomaton enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
