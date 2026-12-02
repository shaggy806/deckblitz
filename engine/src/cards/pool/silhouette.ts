import { defineCard } from "../define.js";

// EDHREC rank 32027.
//
// - "A spell or ability that targets that creature would cause a source to
//   deal damage": `byTargetingRecipient`, the spell or ability resolving as
//   the damage is dealt, whatever source it has deal it (a fight's other
//   creature too); `object: 0` holds it to the creature in its stint now.
const TEXT =
  "Choose target creature. If a spell or ability that targets that creature would cause a source to deal damage to that creature this turn, prevent that damage.";

export default defineCard({
  name: "Silhouette",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["instant"],
  text: TEXT,
  targets: ["creature"],
  effect: {
    kind: "replacement-effect",
    replacement: { event: "would-deal-damage", byTargetingRecipient: true, instead: { prevent: true } },
    duration: "end-of-turn",
    object: 0,
  },
});
