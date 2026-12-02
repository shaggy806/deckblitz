import { defineCard } from "../define.js";

// Champions of Kamigawa (CHK). EDHREC rank 32011. "Change any targets"
// (rule 115.7c): any number of the spell's targets, each to another legal
// one, chosen as Sideswipe resolves; keeping them all is changing none, so
// "you may" needs nothing more.
export default defineCard({
  name: "Sideswipe",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["instant"],
  text: "You may change any targets of target Arcane spell.",
  targets: [{ kind: "spell", filter: { subtype: "Arcane" } }],
  effect: { kind: "change-targets", target: 0, how: "change-any" },
});
