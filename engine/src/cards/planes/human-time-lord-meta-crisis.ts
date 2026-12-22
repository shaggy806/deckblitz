import { defineCard } from "../define.js";

// WHO. Each player's one or two are chosen in turn order, then the tokens are
// all made at once, then the counters all put (rule 101.4).

const ENCOUNTER_TEXT =
  "When you encounter Human—Time Lord Meta-Crisis, each player chooses one or two creatures they control. Each player creates a token that's a copy of the first creature they chose, except it isn't legendary. Then each player who chose a second creature puts a number of +1/+1 counters on the token they created equal to the power of the second creature they chose.";

const A_CREATURE_OF_THEIRS = { type: "creature", controlledBy: "you" } as const;

export default defineCard({
  name: "Human—Time Lord Meta-Crisis",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT} (Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "vote",
            choose: true,
            for: {
              permanent: A_CREATURE_OF_THEIRS,
              own: true,
              prompt: "Choose a creature you control: you create a token that's a copy of it",
              and: {
                permanent: A_CREATURE_OF_THEIRS,
                another: true,
                upTo: 1,
                prompt: "You may choose a second creature you control: the token gets +1/+1 counters equal to its power",
              },
            },
          },
          {
            kind: "for-each-voted",
            which: "voted",
            eachVote: "first",
            simultaneous: true,
            effect: {
              kind: "create-token-copy",
              of: 0,
              count: 1,
              who: "that-player",
              exceptions: { removeSupertypes: ["legendary"] },
            },
          },
          {
            kind: "for-each-voted",
            which: "voted",
            eachVote: "second",
            simultaneous: true,
            // Every token they created with it, should a replacement have made
            // more than one.
            effect: {
              kind: "as-player",
              who: "that-player",
              effect: {
                kind: "add-counter-all",
                filter: { thisWay: "created", controlledBy: "you" },
                counter: "+1/+1",
                amount: { powerOf: 0 },
              },
            },
          },
        ],
      },
      resolve: null,
      text: ENCOUNTER_TEXT,
    },
  ],
});
