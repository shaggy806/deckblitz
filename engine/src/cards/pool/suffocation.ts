import { defineCard } from "../define.js";

// EDHREC rank 32113. "Red instant or sorcery" is red instant or red sorcery
// (the ruling). The condition is the journal's `damaged-by` word, each source
// read as it dealt the damage; "the controller of the last … spell that dealt
// damage to you this turn" is the `{ lastToDamageYou }` player, read as it
// resolves (a later one, cast in response, is the last by then).

const RED_SPELL = { colors: ["R"], typesAnyOf: ["instant", "sorcery"] } as const;

export default defineCard({
  name: "Suffocation",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["instant"],
  text: "Cast this spell only if you were dealt damage this turn by a red instant or sorcery spell.\nSuffocation deals 4 damage to the controller of the last red instant or sorcery spell that dealt damage to you this turn.\nDraw a card at the beginning of the next turn's upkeep.",
  castOnlyIf: { kind: "turn-history", what: "damaged-by", who: "you", filter: RED_SPELL },
  effect: {
    kind: "sequence",
    effects: [
      { kind: "damage", amount: 4, who: { lastToDamageYou: RED_SPELL } },
      {
        kind: "delayed-trigger",
        at: { step: "upkeep", which: "next-turn" },
        effect: { kind: "draw", amount: 1 },
        text: "Draw a card at the beginning of the next turn's upkeep.",
      },
    ],
  },
});
