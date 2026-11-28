import { defineCard } from "../define.js";
import { cumulativeUpkeep } from "../helpers.js";

// EDHREC rank 30200. Sleight of Mind's text change (rule 612; both words
// chosen as it resolves, a different word for the same one), aimed at a white
// enchantment you control that doesn't have cumulative upkeep now
// (`hasKeyword: "cumulative-upkeep"`, granted included, so one this already
// changed can't be chosen again); then the enchantment gains the helper's
// cumulative upkeep ability for good, stamped `keywordOf` like a printed one.

const TAP_TEXT =
  'Change the text of target white enchantment you control that doesn\'t have cumulative upkeep by replacing all instances of one color word with another. (For example, you may change "black creatures can\'t attack" to "blue creatures can\'t attack.") That enchantment gains "Cumulative upkeep {1}." (At the beginning of its controller\'s upkeep, that player puts an age counter on it, then sacrifices it unless they pay its upkeep cost for each age counter on it.)';

export default defineCard({
  name: "Balduvian Shaman",
  manaCost: "{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Human", "Cleric", "Shaman"],
  power: 1,
  toughness: 1,
  text: `{T}: ${TAP_TEXT}`,
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [
        {
          kind: "permanent",
          filter: {
            type: "enchantment",
            colors: ["W"],
            controlledBy: "you",
            not: { hasKeyword: "cumulative-upkeep" },
          },
        },
      ],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "change-text", target: 0, words: "color", duration: "permanent" },
          { kind: "grant-triggered", target: 0, ability: cumulativeUpkeep("{1}"), duration: "permanent" },
        ],
      },
      resolve: null,
      text: `{T}: ${TAP_TEXT}`,
    },
  ],
});
