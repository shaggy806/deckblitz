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
    },
    {
      name: "Felidar Sovereign at 40 life before a board wipe",
      why: "In Commander its 40 life is where everyone starts: it wins at the next upkeep unless answered.",
      board: ["Plains", "Plains", "Plains", "Plains", "Plains", "Plains"],
      hand: ["Felidar Sovereign", "Wrath of God", "Arcane Signet"],
      opponents: { bob: { board: ["Grizzly Bears", "Hill Giant"] } },
      turns: 2,
      round: 8,
      expect: [{ cast: "Felidar Sovereign", on: 1 }, { never: /Wrath of God/ }],
    },
    {
      name: "Revel in Riches with ten Treasures before a bigger body",
      why: "Ten Treasures are already there: Revel in Riches wins at the next upkeep.",
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", ...Array(10).fill("Treasure Token")],
      hand: ["Revel in Riches", "Gray Merchant of Asphodel"],
      turns: 2,
      round: 8,
      expect: [{ before: ["Revel in Riches", "Gray Merchant of Asphodel"] }, { cast: "Revel in Riches", on: 1 }],
    },
    {
      name: "Test of Endurance at 20 life waits for the body",
      why: "The control: thirty life short, the enchantment does nothing yet and the Angel does.",
      board: ["Plains", "Plains", "Plains", "Plains", "Plains"],
      hand: ["Test of Endurance", "Serra Angel"],
      life: 20,
      turns: 1,
      round: 6,
      expect: [{ cast: "Serra Angel", on: 1 }],
    },
    {
      name: "an opponent's Test of Endurance at 60 life is what Vindicate takes",
      why: "Bob wins at his upkeep. His Shivan Dragon is the bigger permanent and the wrong answer.",
      board: ["Plains", "Swamp", "Plains", "Swamp"],
      hand: ["Vindicate"],
      opponents: { bob: { board: ["Test of Endurance", "Shivan Dragon"], life: 60 } },
      turns: 1,
      round: 8,
      expect: [
        { cast: "Vindicate", on: 1 },
        (run) => {
          const there = run.state.zones.shared.battlefield.some((id) => run.state.objects[id]?.cardName === "Test of Endurance");
          return { passed: !there, detail: "Test of Endurance is gone at the end" };
        },
      ],
    },
    {
      name: "an opponent's Felidar Sovereign at 70 life is worth Wrath of God, our own two creatures and all",
      why: "Bob wins at his upkeep and no attack brings him under 40. The wipe was kept for a fuller board, and the game was lost (2026-12-29).",
      board: ["Plains", "Plains", "Plains", "Plains", "Hill Giant", "Grizzly Bears"],
      hand: ["Wrath of God"],
      opponents: { bob: { board: ["Felidar Sovereign"], life: 70 } },
      turns: 1,
      round: 8,
      expect: [{ cast: "Wrath of God", on: 1 }],
    },
    {
      name: "an opponent's Angel of Destiny at 59 life is what Vindicate takes",
      why: "15 life over the start, each player she attacks loses the game that turn. The Gigantosaurus beside her is only bigger.",
      board: ["Plains", "Swamp", "Plains", "Swamp"],
      hand: ["Vindicate"],
      opponents: { bob: { board: ["Angel of Destiny", "Gigantosaurus"], life: 59 } },
      turns: 1,
      round: 8,
      expect: [
        { cast: "Vindicate", on: 1 },
        (run) => {
          const there = run.state.zones.shared.battlefield.some((id) => run.state.objects[id]?.cardName === "Angel of Destiny");
          return { passed: !there, detail: "Angel of Destiny is gone at the end" };
        },
      ],
    },
  ],
};
