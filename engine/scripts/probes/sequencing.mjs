// The order of one turn's plays: what makes the rest cheaper or better goes
// first. Siblings of the October sequencing misplays (Urza's Incubator after
// Miirym, Dragon Tempest after the Dragon, Garruk's Uprising after Dragonhawk).

export default {
  concept: "In one turn, the play that makes the others cheaper or better goes first",
  from: "docs/bot-misplays.md 2026-10-07 (Urza's Incubator, Dragon Tempest), 2026-11-17 (Garruk's Uprising)",
  boards: [
    {
      name: "cost reducer before the spells it discounts",
      why: "Emerald Medallion first makes Bears and Courser cost three between them: all three on six lands. Any other order leaves one in hand.",
      board: ["Forest", "Forest", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Grizzly Bears", "Centaur Courser", "Emerald Medallion"],
      round: 6,
      expect: [{ cast: "Emerald Medallion", on: 1 }, { cast: "Grizzly Bears", on: 1 }, { cast: "Centaur Courser", on: 1 }],
    },
    {
      name: "mana rock before the spell it helps pay for",
      why: "Sol Ring first leaves five mana for the Baloth; the Baloth first leaves none for the Ring.",
      board: ["Forest", "Forest", "Forest", "Forest"],
      hand: ["Rumbling Baloth", "Sol Ring"],
      round: 4,
      expect: [{ cast: "Sol Ring", on: 1 }, { cast: "Rumbling Baloth", on: 1 }],
    },
    {
      name: "enters-the-battlefield payoff before the creatures",
      why: "Impact Tremors first pings for both creatures; after them it pings for neither.",
      board: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain"],
      hand: ["Raging Goblin", "Goblin Piker", "Impact Tremors"],
      round: 5,
      expect: [{ cast: "Impact Tremors", on: 1 }, { before: ["Impact Tremors", "Raging Goblin"] }, { before: ["Impact Tremors", "Goblin Piker"] }],
    },
    {
      name: "haste for the creature cast after it",
      why: "Fervor first and the Baloth attacks this turn; Baloth first and four damage waits a turn.",
      board: ["Mountain", "Mountain", "Mountain", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Rumbling Baloth", "Fervor"],
      round: 7,
      expect: [{ before: ["Fervor", "Rumbling Baloth"] }, { attack: /Rumbling Baloth/, on: 1 }],
    },
  ],
};
