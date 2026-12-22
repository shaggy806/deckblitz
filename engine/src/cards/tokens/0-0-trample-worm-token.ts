import { defineCard } from "../define.js";

// A 0/0 green Worm with trample (Forbidden Peach Orchard's), its counters put on
// once it's made. Its in-game name (rule 111.4) is `tokenName`.
export default defineCard({
  name: "0/0 Trample Worm Token",
  tokenName: "Worm Token",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Worm"],
  power: 0,
  toughness: 0,
  keywords: ["trample"],
  text: "Trample",
});
