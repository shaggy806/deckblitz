import { defineCard } from "../define.js";

// ounk (a playtest phenomenon). "They … ignore one of the results": whoever is
// rolling picks which die goes, once all of them are thrown (rule 706.6). "One
// or more dice" are planar dice too (901.9d), so the planar die is rolled
// twice, one of the faces ignored. "Your next turn" is the next turn of the
// planar controller who encountered it (901.6).
const ENCOUNTER_TEXT =
  "When you encounter this phenomenon, until your next turn, if a player would roll one or more dice, instead they roll that many dice plus one and ignore one of the results.";

export default defineCard({
  name: "Probability Flux",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT}\n(Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "replacement-effect",
        duration: "until-your-next-turn",
        replacement: {
          event: "would-roll-dice",
          who: "any-player",
          instead: { modify: { plus: 1 } },
          ignoreChosen: "roller",
        },
      },
      resolve: null,
      text: ENCOUNTER_TEXT,
    },
  ],
});
