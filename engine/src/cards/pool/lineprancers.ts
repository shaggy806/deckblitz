import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

const ENTERS =
  "When Lineprancers enters, you get {TK}{TK}, then you may put a power and toughness sticker on a creature you own.";
const LURE =
  "{3}{G}: Target creature you don't control blocks target creature you control with a power and toughness sticker on it other than Lineprancers this turn if able.";

export default defineCard({
  name: "Lineprancers",
  manaCost: "{1}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Centaur", "Performer"],
  power: 2,
  toughness: 2,
  text: `${ENTERS}\n${LURE}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-player-counters", counter: "ticket", amount: 2 },
          putStickerOnPermanentYouOwn({
            sticker: "pt",
            filter: { type: "creature", ownedBy: "you" },
            prompt: "You may put a power and toughness sticker on a creature you own",
          }),
        ],
      },
      text: ENTERS,
    },
  ],
  activated: [
    {
      cost: { mana: "{3}{G}", tap: false },
      targets: [
        "creature-an-opponent-controls",
        {
          kind: "other",
          of: { kind: "permanent", filter: { type: "creature", controlledBy: "you", hasSticker: "pt" } },
        },
      ],
      effect: { kind: "restrict", target: 0, restrictions: [{ kind: "must-block", attacker: 1 }] },
      resolve: null,
      text: LURE,
    },
  ],
});
