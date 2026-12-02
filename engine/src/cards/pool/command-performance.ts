import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

export default defineCard({
  name: "Command Performance",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["sorcery"],
  text: "Choose two —\n• Open an Attraction. (Put the top card of your Attraction deck onto the battlefield.)\n• Roll to visit your Attractions.\n• You get {TK}{TK}.\n• You may put a sticker on a nonland permanent you own.",
  targets: [],
  castModal: {
    minModes: 2,
    maxModes: 2,
    modes: [
      { text: "Open an Attraction.", targets: [], effect: { kind: "open-attraction" } },
      { text: "Roll to visit your Attractions.", targets: [], effect: { kind: "roll-to-visit" } },
      { text: "You get {TK}{TK}.", targets: [], effect: { kind: "add-player-counters", counter: "ticket", amount: 2 } },
      {
        text: "You may put a sticker on a nonland permanent you own.",
        targets: [],
        effect: putStickerOnPermanentYouOwn(),
      },
    ],
  },
});
