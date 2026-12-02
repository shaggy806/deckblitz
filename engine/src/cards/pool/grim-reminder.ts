import { defineCard } from "../define.js";

// Time Spiral (TSP). The find is revealed and stays in the library
// (`destination: "stay"`, `shufflesLater`); its `then`, applied whatever was
// found (`thenAlways`), the find as target 0, takes 6 life from each opponent
// with a spell of that name among the ones they cast this turn — each read as
// it was cast (`cast-this-turn` over `spellsCastThisTurnAs`, `sameNameWith: 0`
// bound to the find's name as it applies, rule 201.2a) — then shuffles. With
// nothing found, no name is named and nobody loses life.

const SPELL_TEXT =
  "Search your library for a nonland card and reveal it. Each opponent who cast a spell this turn with the same name as that card loses 6 life. Then shuffle.";
const RETURN_TEXT = "{B}{B}: Return this card from your graveyard to your hand. Activate only during your upkeep.";

export default defineCard({
  name: "Grim Reminder",
  manaCost: "{2}{B}",
  colors: ["B"],
  types: ["instant"],
  text: `${SPELL_TEXT}\n${RETURN_TEXT}`,
  effect: {
    kind: "search-library",
    filter: { notTypes: ["land"] },
    destination: "stay",
    min: 0,
    max: 1,
    reveal: true,
    shufflesLater: true,
    thenAlways: true,
    then: {
      kind: "sequence",
      effects: [
        {
          kind: "for-each-player",
          who: "each-opponent",
          whoIf: {
            kind: "of-player",
            player: "that-player",
            condition: { kind: "cast-this-turn", filter: { sameNameWith: 0 } },
          },
          effect: { kind: "lose-life", amount: 6, who: "that-player" },
        },
        { kind: "shuffle-library", searchers: true },
      ],
    },
  },
  activated: [
    {
      cost: { mana: "{B}{B}", tap: false },
      targets: [],
      effect: { kind: "return-to-hand", target: "source", from: "graveyard" },
      zone: "graveyard",
      staysInZone: true,
      condition: { kind: "all", of: [{ kind: "your-turn" }, { kind: "turn-structure", steps: ["upkeep"] }] },
      resolve: null,
      text: RETURN_TEXT,
    },
  ],
});
