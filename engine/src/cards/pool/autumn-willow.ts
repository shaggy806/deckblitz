import { defineCard } from "../define.js";

// The permission is the target player's (`to: 0`), over Autumn Willow as it
// is now: a later Autumn Willow is a new object (rule 400.7). Shroud alone is
// set aside (rule 702.18); protection and hexproof still apply.
const SHROUD = "Shroud (This creature can't be the target of spells or abilities.)";
const ACT =
  "{G}: Until end of turn, Autumn Willow can be the target of spells and abilities controlled by target player as though it didn't have shroud.";

export default defineCard({
  name: "Autumn Willow",
  manaCost: "{4}{G}{G}",
  colors: ["G"],
  types: ["creature"],
  supertypes: ["legendary"],
  subtypes: ["Avatar"],
  power: 4,
  toughness: 4,
  text: `${SHROUD}\n${ACT}`,
  keywords: ["shroud"],
  activated: [
    {
      cost: { mana: "{G}", tap: false },
      targets: ["player"],
      effect: { kind: "player-effect", duration: "end-of-turn", to: 0, targetsDespiteShroud: "source" },
      resolve: null,
      text: ACT,
    },
  ],
});
