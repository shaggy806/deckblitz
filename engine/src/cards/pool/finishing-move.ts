import { defineCard } from "../define.js";
import { getTicketsThenSticker } from "../helpers.js";

export default defineCard({
  name: "Finishing Move",
  manaCost: "{2}{G}",
  colors: ["G"],
  types: ["sorcery"],
  text: "You get {TK}{TK}, then you may put a sticker on a nonland permanent you own. Target creature you control deals damage equal to its power to target creature you don't control.",
  targets: ["creature-you-control", "creature-an-opponent-controls"],
  effect: {
    kind: "sequence",
    effects: [getTicketsThenSticker(2), { kind: "fight", a: 0, b: 1, oneSided: true }],
  },
});
