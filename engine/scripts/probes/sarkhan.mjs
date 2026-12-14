// Sarkhan, Soul Aflame's "you may have Sarkhan become a copy of it until end
// of turn", asked as Terror of the Peaks enters beside other Dragons (a live
// report of 2026-11-19: the bot said no).

const lands = (n) => [...Array(n).fill("Mountain"), "Island", "Island"];
const yes = { move: /Choose Have Sarkhan become a copy/, on: 1 };
const opponents = { bob: { board: ["Grizzly Bears", "Grizzly Bears"] } };

export default {
  concept: "Sarkhan, Soul Aflame becomes the Dragon worth being",
  from: "a live game, 2026-11-19 (docs/bot-gaps.md)",
  boards: [
    {
      name: "a second Terror of the Peaks for the turn, Dragons beside him",
      why: "Sarkhan as Terror attacks as a 5/4 flier this turn where a 2/4 wouldn't, and costs nothing.",
      board: [...lands(4), "Sarkhan, Soul Aflame", "Shivan Dragon", "Shivan Dragon"],
      hand: ["Terror of the Peaks"],
      opponents,
      round: 8,
      expect: [yes],
    },
    {
      name: "with another Dragon still to cast after it",
      why: "The second Dragon entering fires both Terrors: 10 damage instead of 5. Its cost is the {1} Sarkhan's discount would have taken off.",
      board: [...lands(10), "Sarkhan, Soul Aflame", "Shivan Dragon", "Shivan Dragon"],
      hand: ["Terror of the Peaks", "Shivan Dragon"],
      opponents,
      round: 8,
      expect: [yes, { cast: "Shivan Dragon", on: 1 }],
    },
    {
      name: "summoning sick, a creature still to cast after it",
      why: "Sarkhan can't attack, so the copy is worth only the second trigger: Goblin Piker entering is 2 more damage, free.",
      board: [...lands(6), { name: "Sarkhan, Soul Aflame", sick: true }, "Shivan Dragon", "Shivan Dragon"],
      hand: ["Terror of the Peaks", "Goblin Piker"],
      opponents,
      round: 8,
      expect: [yes, { cast: "Goblin Piker", on: 1 }],
    },
    {
      name: "summoning sick, a Dragon still to cast after it",
      why: "Shivan Dragon entering fires both Terrors, 10 instead of 5, for the {1} the discount would have saved.",
      board: [...lands(10), { name: "Sarkhan, Soul Aflame", sick: true }, "Shivan Dragon", "Shivan Dragon"],
      hand: ["Terror of the Peaks", "Shivan Dragon"],
      opponents,
      round: 8,
      expect: [yes, { cast: "Shivan Dragon", on: 1 }],
    },
    {
      name: "summoning sick, nothing more to cast: either answer",
      why: "Nothing enters after it and Sarkhan can't attack: the copy does nothing, so nothing is asked of the answer but the Terror cast.",
      board: [...lands(3), { name: "Sarkhan, Soul Aflame", sick: true }, "Shivan Dragon", "Shivan Dragon"],
      hand: ["Terror of the Peaks"],
      opponents,
      round: 8,
      expect: [{ cast: "Terror of the Peaks", on: 1 }],
    },
  ],
};
