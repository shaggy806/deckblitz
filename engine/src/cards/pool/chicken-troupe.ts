import { defineCard } from "../define.js";
import { getTicketsThenSticker, ward } from "../helpers.js";

export default defineCard({
  name: "Chicken Troupe",
  manaCost: "{1}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Bird", "Performer"],
  power: 2,
  toughness: 2,
  text: "Ward {2} (Whenever this creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {2}.)\nWhen Chicken Troupe enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
  triggered: [
    ward({ mana: "{2}" }),
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: getTicketsThenSticker(1),
      text: "When Chicken Troupe enters, you get {TK}, then you may put a sticker on a nonland permanent you own.",
    },
  ],
});
