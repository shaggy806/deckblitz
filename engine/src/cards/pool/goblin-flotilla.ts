import { defineCard } from "../define.js";

// EDHREC rank 31185.
//
// "Unless you pay {R}, whenever … this combat": an `unless` whose decline sets up a delayed
// "whenever" (`delayed-trigger` `until: "until-end-of-combat"`, Love on the Battlefield's watch),
// its `"self"` this creature: two watches, as Talruum Champion's two triggers — `blocks` with
// `object: "blocked"` (the creature it blocks) and `blocked-by` (each blocker, rule 509.3b-c's
// once per creature).

const TRIGGER_TEXT =
  "At the beginning of each combat, unless you pay {R}, whenever this creature blocks or becomes blocked by a creature this combat, that creature gains first strike until end of turn.";

export default defineCard({
  name: "Goblin Flotilla",
  manaCost: "{2}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Goblin"],
  power: 2,
  toughness: 2,
  keywords: ["islandwalk"],
  text: `Islandwalk (This creature can't be blocked as long as defending player controls an Island.)\n${TRIGGER_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "begin-combat", who: "any" },
      targets: [],
      effect: {
        kind: "unless",
        chooser: "you",
        options: [{ pay: "{R}", text: "Pay {R}" }],
        otherwise: {
          kind: "sequence",
          effects: [
            {
              kind: "delayed-trigger",
              at: { whenever: { on: "blocks", who: "self", object: "blocked" }, until: "until-end-of-combat" },
              effect: { kind: "grant-keyword", target: "trigger-object", keyword: "first-strike", duration: "end-of-turn" },
              text: "Whenever this creature blocks a creature this combat, that creature gains first strike until end of turn.",
            },
            {
              kind: "delayed-trigger",
              at: { whenever: { on: "blocked-by", who: "self" }, until: "until-end-of-combat" },
              effect: { kind: "grant-keyword", target: "trigger-object", keyword: "first-strike", duration: "end-of-turn" },
              text: "Whenever this creature becomes blocked by a creature this combat, that creature gains first strike until end of turn.",
            },
          ],
        },
      },
      resolve: null,
      text: TRIGGER_TEXT,
    },
  ],
});
