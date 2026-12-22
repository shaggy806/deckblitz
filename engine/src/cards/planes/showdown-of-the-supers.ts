import { defineCard } from "../define.js";
import { CHOSEN_THIS_WAY } from "../../effects.js";

// OUNK, a playtest card, with no chaos ability. Nobody sees a choice until all
// have chosen; then the plane keeps each player's (rule 607.2d), and they are
// that for as long as it's face up. Nobody is either if the game began here
// (rule 901.5: nothing triggers). "Attacks a Super Villain" is attacking the
// player, not a planeswalker or battle of theirs (rule 508.1b).

const CHOOSE_TEXT =
  "When you planeswalk here, each player secretly chooses to be a Super Hero or a Super Villain for as long as this plane is face up, then the choices are revealed.";
const HERO_TEXT =
  "Whenever a creature a Super Hero controls attacks a Super Villain, it gets +2/+0 and gains first strike until end of turn.";
const VILLAIN_TEXT = "Whenever a Super Villain commits a crime, each Super Hero loses 2 life.";

export default defineCard({
  name: "Showdown of the Supers",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${CHOOSE_TEXT}\n${HERO_TEXT}\n${VILLAIN_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "vote", choose: true, secret: true, for: { options: ["Super Hero", "Super Villain"] } },
          { kind: "for-each-vote", effect: { kind: "note", word: CHOSEN_THIS_WAY, by: "that-player" } },
        ],
      },
      resolve: null,
      text: CHOOSE_TEXT,
    },
    {
      trigger: {
        on: "attacks",
        who: "any",
        filter: { type: "creature", controllerChoseOnEnter: "Super Hero" },
        attackedPlayer: "chose:Super Villain",
      },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt", target: "trigger-object", power: 2, toughness: 0, duration: "end-of-turn" },
          { kind: "grant-keyword", target: "trigger-object", keyword: "first-strike", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: HERO_TEXT,
    },
    {
      trigger: { on: "event", event: "commits-crime", who: "chose:Super Villain" },
      targets: [],
      effect: { kind: "lose-life", amount: 2, who: "chose:Super Hero" },
      resolve: null,
      text: VILLAIN_TEXT,
    },
  ],
});
