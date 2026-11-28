import { defineCard } from "../define.js";

// EDHREC rank 31062. The sacrifice is a replacement on how it enters (rule
// 614.12), before it's on the battlefield; the P/T it sets is an "as … enters"
// ability's, so a copiable value (rule 707.2) set in layer 1, kept whatever
// later takes its abilities. The totals are the sacrificed creatures' power
// and toughness as they last existed. Off the battlefield it's a 0/0.

const ENTER =
  "As this creature enters, sacrifice any number of creatures. This creature's power becomes the total power of those creatures and its toughness becomes their total toughness.";
const PUMP = "{R}: This creature gets +1/+0 until end of turn.";

export default defineCard({
  name: "Dracoplasm",
  manaCost: "{U}{R}",
  colors: ["U", "R"],
  types: ["creature"],
  subtypes: ["Shapeshifter"],
  power: 0,
  toughness: 0,
  keywords: ["flying"],
  sacrificeOnEnter: { filter: { type: "creature" }, setsPt: "total" },
  text: `Flying\n${ENTER}\n${PUMP}`,
  activated: [
    {
      cost: { mana: "{R}", tap: false },
      targets: [],
      effect: { kind: "modify-pt", target: "source", power: 1, toughness: 0, duration: "end-of-turn" },
      resolve: null,
      text: PUMP,
    },
  ],
});
