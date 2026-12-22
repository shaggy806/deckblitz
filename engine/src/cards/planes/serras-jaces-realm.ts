import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK. Everyone mills before anyone chooses, so a card milled this way is
// among those a player may take back; the choices are made in turn order (rule
// 101.4). X counts your Illusions as the chaos ability goes on the stack, when
// its targets are chosen (rule 115.3 doesn't let one permanent be two of them).

const ARRIVE_TEXT =
  "When you planeswalk here, each player mills four cards, then they return an instant or sorcery card from their graveyard to their hand.";
const CAST_TEXT =
  'Whenever you cast an instant or sorcery spell, create a 4/4 blue Angel Illusion creature token named Phantasmal Angel with flying and "When this token becomes the target of a spell or ability, sacrifice it."';
const CHAOS_TEXT =
  "Whenever chaos ensues, untap up to X target permanents, where X is 1 plus the number of Illusions you control.";

export default defineCard({
  name: "Serra's Jace's Realm",
  colors: [],
  types: ["plane"],
  subtypes: ["Serra's Jace's Realm"],
  text: `${ARRIVE_TEXT}\n${CAST_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "mill", target: "each-player", amount: 4 },
          {
            kind: "for-each-player",
            who: "each-player",
            effect: {
              kind: "look-and-choose",
              player: "that-player",
              zone: "graveyard",
              filter: { typesAnyOf: ["instant", "sorcery"] },
              min: 1,
              max: 1,
              destination: "hand",
              leftover: "stay",
            },
          },
        ],
      },
      resolve: null,
      text: ARRIVE_TEXT,
    },
    {
      trigger: { on: "cast-spell", who: "you", filter: { typesAnyOf: ["instant", "sorcery"] } },
      targets: [],
      effect: { kind: "create-token", token: "Phantasmal Angel", count: 1 },
      resolve: null,
      text: CAST_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [
        {
          kind: "any-number",
          of: "permanent",
          max: { sum: [1, { countOf: { subtype: "Illusion", controlledBy: "you" } }] },
        },
      ],
      effect: { kind: "for-each-target", from: 0, effect: { kind: "untap", target: 0 } },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
