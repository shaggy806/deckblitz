import { defineCard } from "../define.js";

// Marshal's Anthem's shape: the enters ability's group is bounded by how many
// times the creature was kicked, read as the trigger goes on the stack (rule
// 603.3d; 0 when it wasn't cast), then Pixie Dust's flying grant to each.

const ENTER_TEXT =
  "When this creature enters, up to X target creatures gain flying until end of turn, where X is the number of times this creature was kicked.";

export default defineCard({
  name: "Voyager Drake",
  manaCost: "{3}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Drake"],
  power: 3,
  toughness: 3,
  keywords: ["flying"],
  text: `Multikicker {U} (You may pay an additional {U} any number of times as you cast this spell.)\nFlying\n${ENTER_TEXT}`,
  kicker: { cost: "{U}", multi: true },
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [{ kind: "any-number", of: "creature", max: { timesKicked: "source" } }],
      effect: {
        kind: "for-each-target",
        from: 0,
        effect: { kind: "grant-keyword", target: 0, keyword: "flying", duration: "end-of-turn" },
      },
      resolve: null,
      text: ENTER_TEXT,
    },
  ],
});
