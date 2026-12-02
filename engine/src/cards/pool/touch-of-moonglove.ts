import { defineCard } from "../define.js";

// EDHREC rank 22058.
// The delayed "whenever" names the target in its stint as this resolves
// (`damagedThisTurnBy: { source: { target: 0 } }`, bound then); "its
// controller" is the dying creature's, not the target's (the ruling).
const TEXT =
  "Target creature you control gets +1/+0 and gains deathtouch until end of turn. Whenever a creature dealt damage by that creature dies this turn, its controller loses 2 life. (Any amount of damage a creature with deathtouch deals to a creature is enough to destroy it.)";

export default defineCard({
  name: "Touch of Moonglove",
  manaCost: "{B}",
  colors: ["B"],
  types: ["instant"],
  text: TEXT,
  targets: ["creature-you-control"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "modify-pt", target: 0, power: 1, toughness: 0, duration: "end-of-turn" },
      { kind: "grant-keyword", target: 0, keyword: "deathtouch", duration: "end-of-turn" },
      {
        kind: "delayed-trigger",
        at: {
          whenever: {
            on: "dies",
            who: "any",
            filter: { type: "creature", damagedThisTurnBy: { source: { target: 0 } } },
          },
        },
        effect: { kind: "lose-life", amount: 2, who: { controllerOf: "trigger-object" } },
        text: "Whenever a creature dealt damage by that creature dies this turn, its controller loses 2 life.",
      },
    ],
  },
});
