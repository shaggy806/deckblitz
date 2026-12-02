import { defineCard } from "../define.js";

// EDHREC rank 22679.
//
// The spell that targets him is the trigger's object: he gets +2/+2, then
// his controller may choose new targets for it (rule 115.7d — any number of
// them, each kept or changed; keeping them all is not choosing).

const TEXT =
  "Whenever a player casts a spell that targets Speedball, he gets +2/+2 until end of turn. You may choose new targets for that spell.";

export default defineCard({
  name: "Speedball, New Warrior",
  manaCost: "{2}{U/R}",
  colors: ["U", "R"],
  types: ["creature"],
  supertypes: ["legendary"],
  subtypes: ["Human", "Hero"],
  power: 2,
  toughness: 2,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any", filter: { targets: { source: true } } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "modify-pt", target: "source", power: 2, toughness: 2, duration: "end-of-turn" },
          { kind: "change-targets", target: "trigger-object", how: "choose-new" },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
