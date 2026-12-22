import { defineCard } from "../define.js";

// Unknown Event playtest card. Its first line is two triggers. The fight is an
// activated ability of the plane's: the planar controller's to activate (rules
// 602.2, 901.6), at instant speed. "Who controls the most Food tokens" is
// everyone tied for it, found before anyone draws, as No Witnesses has it:
// with no Food token anywhere, that is every player still in the game.

const FOOD_TEXT = "Whenever you attack and whenever a creature you control fights, create a Food token.";
const FIGHT_TEXT = "{5}: Target creature you control fights target creature an opponent controls.";
const AWAY_TEXT = "When you planeswalk away from here, each player who controls the most Food tokens draws two cards.";

const FOOD = { kind: "create-token", token: "Food Token", count: 1 } as const;

export default defineCard({
  name: "Waffle Hovel",
  colors: [],
  types: ["plane"],
  subtypes: ["Atlanta"],
  text: `${FOOD_TEXT}\n${FIGHT_TEXT}\n${AWAY_TEXT}`,
  activated: [
    {
      zone: "command",
      cost: { mana: "{5}", tap: false },
      targets: ["creature-you-control", "creature-an-opponent-controls"],
      effect: { kind: "fight", a: 0, b: 1 },
      resolve: null,
      text: FIGHT_TEXT,
    },
  ],
  triggered: [
    { trigger: { on: "attack-with", who: "you", atLeast: 1 }, targets: [], effect: FOOD, resolve: null, text: FOOD_TEXT },
    {
      trigger: { on: "event", event: "fights", who: "you-control", filter: { type: "creature" } },
      targets: [],
      effect: FOOD,
      resolve: null,
      text: FOOD_TEXT,
    },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        whoIf: {
          kind: "of-player",
          player: "that-player",
          condition: {
            kind: "player-compare",
            stat: { controls: { subtype: "Food", token: true } },
            compare: "at-least",
            than: "each-opponent",
          },
        },
        effect: { kind: "draw", amount: 2, who: "that-player" },
      },
      resolve: null,
      text: AWAY_TEXT,
    },
  ],
});
