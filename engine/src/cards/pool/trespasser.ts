import { defineCard } from "../define.js";

const ENTERS = "When this creature enters, you may put a name sticker on it.";
const PUMP =
  "{3}{U}: This creature gets +1/+0 until end of turn for each name sticker on it. It can't be blocked this turn.";

export default defineCard({
  name: "_____ _____ _____ Trespasser",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Human", "Rogue", "Guest"],
  power: 2,
  toughness: 1,
  text: `${ENTERS}\n${PUMP}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: { kind: "put-sticker", sticker: "name", optional: true },
      text: ENTERS,
    },
  ],
  activated: [
    {
      cost: { mana: "{3}{U}", tap: false },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "modify-pt",
            target: "source",
            power: { stickersOn: "source", kind: "name" },
            toughness: 0,
            duration: "end-of-turn",
          },
          { kind: "grant-keyword", target: "source", keyword: "unblockable", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: PUMP,
    },
  ],
});
