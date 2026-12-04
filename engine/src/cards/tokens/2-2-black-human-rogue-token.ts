import { defineCard } from "../define.js";

// A 2/2 black Human Rogue — Spectrox Mines's token. ("Human Rogue Token" is
// Distract the Guards's 1/1 white one; the engine keys tokens by name.)
export default defineCard({
  name: "2/2 Black Human Rogue Token",
  art: "578a760b-26c7-4cbb-892a-7d8f2a92ece3",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Human", "Rogue"],
  power: 2,
  toughness: 2,
});
