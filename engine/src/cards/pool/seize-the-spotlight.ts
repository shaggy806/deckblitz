import { defineCard } from "../define.js";

// EDHREC rank 1766.
//
// "Each opponent chooses" isn't a vote (Master of Ceremonies' shape): one at a time from the active
// player, each knowing the choices before theirs (rule 101.4b). The creatures are chosen as it
// resolves, by the caster, never targeted, so hexproof doesn't stop them. Choosing none isn't an
// option unless that player controls none. All are chosen, then taken at once (rules 608.2e, 608.2f):
// what one of them was holding goes back only then, and isn't there to choose. The cards of every
// fortune are one draw and the Treasures one creation (rule 121.2a, Alms Collector's ruling).
const TEXT =
  "Each opponent chooses fame or fortune. For each player who chose fame, gain control of a creature that player controls until end of turn. Untap those creatures and they gain haste until end of turn. For each player who chose fortune, you draw a card and create a Treasure token.";

export default defineCard({
  name: "Seize the Spotlight",
  manaCost: "{2}{R}",
  colors: ["R"],
  types: ["sorcery"],
  text: TEXT,
  effect: {
    kind: "sequence",
    effects: [
      { kind: "vote", choose: true, who: "each-opponent", for: { options: ["fame", "fortune"] } },
      {
        kind: "for-each-vote",
        option: 0,
        effect: {
          kind: "choose-permanents",
          filter: { type: "creature" },
          controlledByPlayer: "that-player",
          min: 1,
          upTo: 1,
          prompt: "Gain control of a creature that player controls until end of turn",
          thenTogether: true,
          then: { kind: "sequence", effects: [] },
        },
      },
      { kind: "gain-control-all", filter: { type: "creature", thisWay: "chosen" }, untilEndOfTurn: true },
      { kind: "untap-all", filter: { type: "creature", thisWay: "chosen" } },
      { kind: "grant-keyword-all", filter: { type: "creature", thisWay: "chosen" }, keyword: "haste", duration: "end-of-turn" },
      { kind: "draw", amount: { votesFor: 1 } },
      { kind: "create-token", token: "Treasure Token", count: { votesFor: 1 } },
    ],
  },
});
