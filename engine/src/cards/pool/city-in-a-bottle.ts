import { defineCard } from "../define.js";

// EDHREC rank 32041. Arabian Nights.
//
// "A name originally printed in the Arabian Nights expansion" is the name's
// first printing, "even if the physical card representing that permanent is a
// reprint with a different expansion symbol" (the ruling; `cards/original-set.ts`),
// read by the name a permanent or card has now. The first line is a state
// trigger (rule 603.8): one instance whenever any such permanent other than
// this one is on the battlefield, not again until it has left the stack; as it
// resolves, every such permanent then on the battlefield goes at once. Tokens
// stay (the ruling: "Token creatures and counters created by Arabian Nights
// cards are not removed"). City in a Bottle is itself an Arabian Nights card,
// so the second line stops it being recast while one is out.

const SACRIFICE =
  "Whenever one or more other nontoken permanents with a name originally printed in the Arabian Nights expansion are on the battlefield, their controllers sacrifice them.";
const CANT =
  "Players can't cast spells or play lands with a name originally printed in the Arabian Nights expansion.";

const ARABIAN = { token: false, nameOriginallyPrintedIn: "arn" } as const;

export default defineCard({
  name: "City in a Bottle",
  manaCost: "{2}",
  colors: [],
  types: ["artifact"],
  text: `${SACRIFICE}\n${CANT}`,
  triggered: [
    {
      trigger: {
        on: "state",
        state: {
          kind: "aggregate",
          value: { aggregate: "count", filter: ARABIAN, excludeSelf: true },
          compare: { op: "gte", n: 1 },
        },
      },
      targets: [],
      effect: { kind: "sacrifice-all", who: "each-player", filter: { ...ARABIAN, isSource: false } },
      resolve: null,
      text: SACRIFICE,
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      prohibits: [
        { act: "cast", who: "each-player", filter: { nameOriginallyPrintedIn: "arn" } },
        { act: "play-land", who: "each-player", filter: { nameOriginallyPrintedIn: "arn" } },
      ],
      text: CANT,
    },
  ],
});
