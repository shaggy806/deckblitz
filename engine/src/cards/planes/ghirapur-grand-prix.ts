import { defineCard } from "../define.js";

// Unknown Event playtest card. "All players start their engines!" is what its
// reminder text says: each player with no speed gets a speed of 1 (rule
// 702.179a's result, for everyone, without a permanent of theirs), and the
// inherent ability that raises it comes with it (702.179d). It happens once,
// as the ability resolves: a player who has speed already keeps what they
// have. It has no chaos ability.

const START_TEXT = "When you planeswalk here, all players start their engines!";
const END_TEXT = "At the beginning of your end step, put X +1/+1 counters on target creature you control, where X is your speed.";
const AWAY_TEXT =
  "When you planeswalk away from Ghirapur Grand Prix, each player with the highest speed among players creates three Treasure tokens.";

export default defineCard({
  name: "Ghirapur Grand Prix",
  colors: [],
  types: ["plane"],
  subtypes: ["Avishkar"],
  text: `${START_TEXT} (If you have no speed, it starts at 1. It increases once on each of your turns when an opponent loses life. Max speed is 4.)\n${END_TEXT}\n${AWAY_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        whoIf: { kind: "speed", who: "that-player", atMost: 0 },
        effect: { kind: "increase-speed", amount: 1, who: "that-player" },
      },
      resolve: null,
      text: START_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: ["creature-you-control"],
      effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: { speed: "you" } },
      resolve: null,
      text: END_TEXT,
    },
    // Everyone tied for the highest is "with the highest speed", found before
    // anyone creates anything.
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        whoIf: {
          kind: "of-player",
          player: "that-player",
          condition: { kind: "player-compare", stat: "speed", compare: "at-least", than: "each-opponent" },
        },
        effect: { kind: "create-token", token: "Treasure Token", count: 3, who: "that-player" },
      },
      resolve: null,
      text: AWAY_TEXT,
    },
  ],
});
