import { defineCard } from "../define.js";

/**
 * Li'l Giri Saves the Day's token (PSSC). "Create Li'l Giri, a legendary 1/1
 * colorless Food Warrior artifact creature token" lists all it has (rule
 * 111.9): a named token isn't the predefined Food token (111.10b), so it has
 * no "{2}, {T}, Sacrifice". Scryfall has no card for it, so no art.
 */
export default defineCard({
  name: "Li'l Giri",
  colors: [],
  supertypes: ["legendary"],
  types: ["artifact", "creature"],
  subtypes: ["Food", "Warrior"],
  power: 1,
  toughness: 1,
});
