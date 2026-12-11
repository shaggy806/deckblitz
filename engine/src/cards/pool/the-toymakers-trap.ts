import { defineCard } from "../define.js";

// EDHREC rank 13781.
// Rulings:
//   [2023-10-13] If The Toymaker's Trap leaves the battlefield and later returns to the
//     battlefield, it has no memory of which numbers were chosen for its effect before. The same
//     is true if you control a second copy of it.
//   [2023-10-13] To secretly choose a number, write a number from 1 to 5 down without showing it
//     to anyone else.
//
// The secret number and the guess are one secret `vote` of numbers 1-5 by you,
// then the chosen opponent (`startingWith: "you"`): nobody sees yours, and both
// are revealed together once the guess is in. Yours is `fresh` — never one
// chosen for this permanent before (`GameObject.numbersChosen`); with all five
// used there is no vote ("if you do"), and nothing else happens. The guess may
// be any number from 1 to 5. A match is yours both the highest and the lowest.

const TEXT =
  "At the beginning of your upkeep, secretly choose a number between 1 and 5 that hasn't been chosen. If you do, an opponent guesses which number you chose, then you reveal the number you chose. If they guessed wrong, they lose life equal to the number they guessed and you draw a card. If they guessed right, sacrifice this enchantment.";

export default defineCard({
  name: "The Toymaker's Trap",
  manaCost: "{2}{B}",
  colors: ["B"],
  types: ["enchantment"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "choose-opponent",
        then: {
          kind: "sequence",
          effects: [
            {
              kind: "vote",
              choose: true,
              secret: true,
              guess: true,
              who: { youAnd: "that-player" },
              startingWith: "you",
              for: { number: { min: 1, max: 5, fresh: true } },
            },
            {
              kind: "conditional",
              condition: { kind: "votes-cast" },
              then: {
                kind: "conditional",
                condition: {
                  kind: "all",
                  of: [
                    { kind: "voted-number", who: "you", is: "highest" },
                    { kind: "voted-number", who: "you", is: "lowest" },
                  ],
                },
                then: { kind: "sacrifice-source" },
                else: {
                  kind: "sequence",
                  effects: [
                    { kind: "lose-life", who: "that-player", amount: { votedNumber: "that-player" } },
                    { kind: "draw", amount: 1 },
                  ],
                },
              },
            },
          ],
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
