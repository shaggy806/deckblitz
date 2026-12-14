export default {
  concept: "A card that wins the game on a condition already met is cast at once",
  from: "the EDHREC average-deck survey of 2026-12-14 (Oloro, pod 7 seed 1: Test of Endurance held from 57 life on turn 21 to turn 33)",
  boards: [
    {
      name: "Test of Endurance at 60 life before a body",
      why: "At 50 or more life Test of Endurance wins at the next upkeep. Nothing else in hand matters.",
      board: ["Plains", "Plains", "Plains", "Plains"],
      hand: ["Test of Endurance", "Serra Angel"],
      life: 60,
      turns: 2,
      round: 6,
      expect: [{ cast: "Test of Endurance", on: 1 }],
    },
    {
      name: "Test of Endurance at 60 life before a board wipe it doesn't need",
      why: "Oloro's turn 29: 133 life, no creatures of its own, and it cast Farewell instead. Six lands pay for one of them.",
      board: ["Plains", "Plains", "Plains", "Plains", "Plains", "Plains"],
      hand: ["Test of Endurance", "Wrath of God", "Arcane Signet"],
      opponents: { bob: { board: ["Grizzly Bears", "Hill Giant"] } },
      life: 60,
      turns: 2,
      round: 8,
      expect: [{ cast: "Test of Endurance", on: 1 }],
      known: "A win-the-game card whose condition is already met is held for other plays",
    },
  ],
};
