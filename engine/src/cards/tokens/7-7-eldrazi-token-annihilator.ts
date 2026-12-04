import { defineCard } from "../define.js";
import { annihilator } from "../helpers.js";

// A 7/7 colourless Eldrazi with annihilator 1 — Hedron Fields of Agadeem's
// token. ("Eldrazi Token" is Idol of Oblivion's 10/10; the engine keys tokens
// by name.)
export default defineCard({
  name: "7/7 Eldrazi Token (Annihilator 1)",
  art: "c9d54def-823f-4997-b0eb-6c5e44de77bd",
  types: ["creature"],
  subtypes: ["Eldrazi"],
  power: 7,
  toughness: 7,
  text: "Annihilator 1 (Whenever this creature attacks, defending player sacrifices a permanent.)",
  triggered: [annihilator(1)],
});
