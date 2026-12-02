import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

export default defineCard({
  name: "Park Bleater",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Goat", "Employee"],
  power: 2,
  toughness: 2,
  text: "Whenever another creature you own enters, you get {TK}.\n{W}, {T}: You may put a sticker on a creature you own that entered this turn.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "any", filter: { type: "creature", ownedBy: "you" }, otherOnly: true },
      targets: [],
      resolve: null,
      effect: { kind: "add-player-counters", counter: "ticket", amount: 1 },
      text: "Whenever another creature you own enters, you get {TK}.",
    },
  ],
  activated: [
    {
      cost: { mana: "{W}", tap: true },
      targets: [],
      resolve: null,
      effect: putStickerOnPermanentYouOwn({
        filter: { type: "creature", ownedBy: "you", enteredThisTurn: true },
        prompt: "You may put a sticker on a creature you own that entered this turn",
      }),
      text: "{W}, {T}: You may put a sticker on a creature you own that entered this turn.",
    },
  ],
});
