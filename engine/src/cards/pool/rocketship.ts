import { defineCard } from "../define.js";
import { CHOSEN_LETTER } from "../../effects.js";
import { crew, crewText } from "../helpers.js";

const ENTERS = "When this Vehicle enters, you may put up to two name stickers on it.";
const ATTACKS =
  "Whenever this Vehicle attacks, choose a letter. This Vehicle gets +1/+1 until end of turn for each name sticker on it that begins with the chosen letter.";

const oneNameSticker = { kind: "put-sticker", sticker: "name", optional: true } as const;
const beginningWith = { stickersOn: "source", kind: "name", beginsWith: CHOSEN_LETTER } as const;

// Its two blanks are each a gap for a sticker's word: the first sticker
// fills the first, the second the other (`nameWithSticker`).
export default defineCard({
  name: "_____ _____ Rocketship",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  subtypes: ["Vehicle"],
  power: 2,
  toughness: 3,
  keywords: ["flying"],
  text: `Flying\n${ENTERS}\n${ATTACKS}\n${crewText(2)}`,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      effect: { kind: "sequence", effects: [oneNameSticker, oneNameSticker] },
      text: ENTERS,
    },
    {
      trigger: { on: "attacks", who: "self" },
      targets: [],
      resolve: null,
      effect: {
        kind: "choose-value",
        value: "letter",
        then: { kind: "modify-pt", target: "source", power: beginningWith, toughness: beginningWith, duration: "end-of-turn" },
      },
      text: ATTACKS,
    },
  ],
  activated: [crew(2, crewText(2))],
});
