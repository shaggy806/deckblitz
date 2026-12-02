import { defineCard } from "../define.js";

const TEXT =
  "Basic lands each player controls have shroud as long as that player controls three or fewer lands. (They can't be the targets of spells or abilities.)";

export default defineCard({
  name: "Sheltering Prayers",
  manaCost: "{W}",
  colors: ["W"],
  types: ["enchantment"],
  text: TEXT,
  static: [
    {
      // "That player" is each basic land's own controller: read per land.
      affects: {
        scope: "filter",
        filter: {
          type: "land",
          supertype: "basic",
          controllerControlsCount: { filter: { type: "land" }, count: { op: "lte", n: 3 } },
        },
      },
      grantKeywords: ["shroud"],
      text: TEXT,
    },
  ],
});
