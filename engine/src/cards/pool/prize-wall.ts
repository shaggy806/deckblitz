import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

export default defineCard({
  name: "Prize Wall",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Wall"],
  power: 0,
  toughness: 4,
  keywords: ["defender"],
  text: "Defender\n{U}, {T}: You get {TK}.\n{4}{U}, {T}: You may put a sticker on a nonland permanent you own. Activate only as a sorcery.",
  activated: [
    {
      cost: { mana: "{U}", tap: true },
      targets: [],
      resolve: null,
      effect: { kind: "add-player-counters", counter: "ticket", amount: 1 },
      text: "{U}, {T}: You get {TK}.",
    },
    {
      cost: { mana: "{4}{U}", tap: true },
      sorcerySpeed: true,
      targets: [],
      resolve: null,
      effect: putStickerOnPermanentYouOwn(),
      text: "{4}{U}, {T}: You may put a sticker on a nonland permanent you own. Activate only as a sorcery.",
    },
  ],
});
