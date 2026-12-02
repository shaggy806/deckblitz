import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

export default defineCard({
  name: "Robo-Piñata",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["artifact", "creature"],
  subtypes: ["Clown", "Robot"],
  power: 2,
  toughness: 1,
  text: "When Robo-Piñata dies, choose one —\n• You get {TK}{TK}.\n• You may put a sticker on a nonland permanent you own.",
  triggered: [
    {
      trigger: { on: "dies", who: "self" },
      targets: [],
      resolve: null,
      effect: {
        kind: "modal",
        announced: true,
        minModes: 1,
        maxModes: 1,
        modes: [
          { text: "You get {TK}{TK}.", effect: { kind: "add-player-counters", counter: "ticket", amount: 2 } },
          { text: "You may put a sticker on a nonland permanent you own.", effect: putStickerOnPermanentYouOwn() },
        ],
      },
      text: "When Robo-Piñata dies, choose one —\n• You get {TK}{TK}.\n• You may put a sticker on a nonland permanent you own.",
    },
  ],
});
