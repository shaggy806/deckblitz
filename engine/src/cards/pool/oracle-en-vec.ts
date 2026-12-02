import { defineCard } from "../define.js";

// EDHREC rank 24198.
//
// Rulings:
//   The way the card works is that the target player chooses which creatures will attack on
//     their next turn. Creatures which are chosen to attack, but do not attack, are destroyed at
//     the end of that turn. Creatures which are not chosen to be attackers are not affected in any
//     way other than being unable to attack.
//
// The target opponent chooses (`chooser: 0`); the `then` over the chosen set
// is theirs, so its "you" is that player. During their next turn the chosen
// creatures attack if able (each its own requirement, given as the turn
// begins: "its controller's next turn" is the chooser's, as they choose only
// among their own), and every other creature can't attack — a rule over the game,
// one that comes under their control later included (rule 611.2c), with
// the chosen ones left out. The delayed destroy is the ability's
// controller's (rule 603.7d), and remembers the chosen creatures, each as the
// object it was (rule 400.7).

const TEXT =
  "{T}: Target opponent chooses any number of creatures they control. During that player's next turn, the chosen creatures attack if able, and other creatures can't attack. At the beginning of that turn's end step, destroy each of the chosen creatures that didn't attack this turn. Activate only during your turn.";

export default defineCard({
  name: "Oracle en-Vec",
  manaCost: "{1}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Human", "Wizard"],
  power: 1,
  toughness: 1,
  text: TEXT,
  activated: [
    {
      cost: { mana: null, tap: true },
      condition: { kind: "your-turn" },
      targets: ["opponent"],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "choose-permanents",
            chooser: 0,
            filter: { type: "creature", controlledBy: "you" },
            // Read from the ability's side: every creature is at least as
            // many as the chooser's.
            upTo: { countOf: { type: "creature" } },
            thenTogether: true,
            then: {
              kind: "sequence",
              effects: [
                {
                  kind: "restrict",
                  filter: { type: "creature" },
                  exceptTargets: true,
                  restrictions: ["cant-attack"],
                  duration: "during-your-next-turn",
                },
                {
                  kind: "for-each-target",
                  from: 0,
                  effect: { kind: "restrict", target: 0, restrictions: ["must-attack"], duration: "during-its-controllers-next-turn" },
                },
              ],
            },
            prompt: "Choose any number of creatures you control: during your next turn they attack if able, and other creatures can't attack",
          },
          {
            kind: "delayed-trigger",
            at: { step: "end", whose: { target: 0 }, which: "next-turn" },
            remember: { those: { set: { thisWay: "chosen" } } },
            text: "Destroy each of the chosen creatures that didn't attack this turn.",
            effect: { kind: "destroy-all", filter: { inSet: { remembered: "those" }, attackedThisTurn: false } },
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
