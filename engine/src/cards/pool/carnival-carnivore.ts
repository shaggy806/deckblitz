import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Carnival Carnivore",
  manaCost: "{5}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Alien", "Crab", "Horror"],
  power: 4,
  toughness: 6,
  keywords: ["deathtouch"],
  text: "Deathtouch\nWhen Carnival Carnivore enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(1),
      text: "When Carnival Carnivore enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
