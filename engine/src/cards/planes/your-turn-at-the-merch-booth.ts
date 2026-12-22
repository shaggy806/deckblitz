import { defineCard } from "../define.js";

// Unknown Event playtest card. "Gets @@@" is three @ counters (rule 122.1), as
// "you get {TK}" is a ticket counter (107.17). Then, one player at a time from
// the planar controller — the active player (311.5), whom turn order starts
// from — each may spend them on either line, one purchase after another, until
// they stop or have none: a card is drawn before they choose what to do with
// the @ left. What they don't spend they keep, for the next time. "A 1/1
// Fblthp Toy" is taken as the Toy named Fblthp that The Merch Booth makes, and
// its @ as a symbol of its own, not that plane's ❖.

const ENCOUNTER_TEXT =
  "When you encounter this phenomenon, each player gets @@@. Starting with you, each player may spend their @.";
const DRAW_TEXT = "@@ — Draw a card.";
const TOY_TEXT = "@ — Create a 1/1 Fblthp Toy artifact creature token.";

export default defineCard({
  name: "Your Turn at the Merch Booth",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT}\n${DRAW_TEXT}\n${TOY_TEXT}\n(Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-player-counters", counter: "@", amount: 3, who: "each-player" },
          {
            kind: "for-each-player",
            who: "each-player",
            effect: {
              kind: "as-player",
              who: "that-player",
              effect: {
                kind: "repeat",
                effect: {
                  kind: "modal",
                  minModes: 0,
                  maxModes: 1,
                  modes: [
                    {
                      text: DRAW_TEXT,
                      onlyIf: { kind: "player-counters", who: "that-player", counter: "@", atLeast: 2 },
                      effect: {
                        kind: "sequence",
                        effects: [
                          { kind: "remove-player-counters", counter: "@", amount: 2 },
                          { kind: "draw", amount: 1 },
                        ],
                      },
                    },
                    {
                      text: TOY_TEXT,
                      onlyIf: { kind: "player-counters", who: "that-player", counter: "@", atLeast: 1 },
                      effect: {
                        kind: "sequence",
                        effects: [
                          { kind: "remove-player-counters", counter: "@", amount: 1 },
                          { kind: "create-token", token: "Fblthp", count: 1 },
                        ],
                      },
                    },
                  ],
                },
                // Another, while they went on spending.
                again: { kind: "amounts", left: { thisWay: "counters-removed" }, op: "gte", right: 1 },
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
