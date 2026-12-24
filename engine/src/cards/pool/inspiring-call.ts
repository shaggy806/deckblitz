import { defineCard } from "../define.js";
import type { CardFilter } from "../../filter.js";

const withCounter: CardFilter = {
  type: "creature",
  controlledBy: "you",
  counters: { kind: "+1/+1", compare: { op: "gte", n: 1 } },
};

export default defineCard({
  name: "Inspiring Call",
  manaCost: "{2}{G}",
  colors: ["G"],
  types: ["instant"],
  text:
    "Draw a card for each creature you control with a +1/+1 counter on it. Those creatures " +
    'gain indestructible until end of turn. (Damage and effects that say "destroy" don\'t ' +
    "destroy them.)",
  effect: {
    kind: "sequence",
    effects: [
      // "Those creatures" are the ones a card is drawn for, so they gain it before the draws: a draw
      // replaced by a creature that enters with counters (Words of Wilding beside Master Biomancer)
      // would be found among them after. Nothing that takes a draw's place can tell the order. The
      // grant is a one-shot on the creatures matching now (the 2017-11-17 rulings: a counter put on
      // later doesn't earn it, and losing the counters later doesn't take it away).
      { kind: "grant-keyword-all", filter: withCounter, keyword: "indestructible", duration: "end-of-turn" },
      { kind: "draw", amount: { countOf: withCounter } },
    ],
  },
});
