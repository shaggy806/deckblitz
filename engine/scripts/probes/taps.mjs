// A creature tapped on our own turn is a blocker gone through every
// opponent's turn. Read as dead to the table's swings added up, the bot
// called its blockers free; one opponent at a time, they weren't.

export default {
  concept: "A blocker isn't tapped for a trifle because the board reads as dead",
  from: "docs/bot-misplays.md 2026-12-15 (Captain N'ghathrod, dead by one) and 2026-12-14 (Bello)",
  boards: [
    {
      name: "two mana creatures are not tapped for a draw spell in front of three boards",
      why: "At 4 life the three boards together are lethal whatever stays home; no one of them alone is, with both Elves up to block. Bello's seat tapped two of five blockers for Big Score and Hedron Archive this way, and Captain N'ghathrod's two for a few milled cards, dead by one (played decks, seed 2, turn 43).",
      board: ["Llanowar Elves", "Llanowar Elves", "Forest", "Forest"],
      hand: ["Harmonize"],
      life: 4,
      opponents: {
        bob: { board: ["Hill Giant", "Hill Giant", "Gray Ogre", "Mountain", "Mountain", "Mountain"] },
        carol: { board: ["Centaur Courser", "Centaur Courser", "Grizzly Bears", "Forest", "Forest", "Forest"] },
        dave: { board: ["Centaur Courser", "Hill Giant", "Grizzly Bears", "Forest", "Forest", "Mountain"] },
      },
      players: 4,
      turns: 1,
      round: 9,
      known: "Read as dead anyway, blockers tapped for mana",
      expect: [{ never: /Cast Harmonize/ }],
    },
  ],
};
