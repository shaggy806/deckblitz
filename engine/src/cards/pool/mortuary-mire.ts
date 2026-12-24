import { defineCard } from "../define.js";
import { entersTappedStatic, manaTapAbility } from "../helpers.js";

export default defineCard({
  name: "Mortuary Mire",
  types: ["land"],
  text:
    "Mortuary Mire enters the battlefield tapped.\n" +
    "When Mortuary Mire enters, you may put target creature card from your graveyard on top of your library.\n" +
    "{T}: Add {B}.",
  static: [entersTappedStatic("Mortuary Mire")],
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      // A target there must be (rule 603.3d), and "you may" is asked as the
      // ability resolves (603.5).
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } }],
      effect: {
        kind: "may",
        prompt: "Put target creature card from your graveyard on top of your library?",
        effect: { kind: "put-on-library", target: 0, position: "top" },
      },
      resolve: null,
      text: "When Mortuary Mire enters, you may put target creature card from your graveyard on top of your library.",
    },
  ],
  activated: [manaTapAbility("B")],
});
