// Which land goes down when: the conditional tapped lands. The first probe
// file (2026-12-11), from the user's question "do bots plan their conditional
// taplands so they come in untapped on the turn they're needed?".

export default {
  concept: "A land is played on the turn its tapped entry costs nothing, and while it still enters untapped",
  from: "docs/bot-misplays.md 2026-10-05 (Glacial Fortress on turn one), whose sibling land cycles were never tried",
  boards: [
    {
      name: "reveal land before the basic it reveals",
      why: "Forest first leaves the Snarl nothing to reveal: it enters tapped on turn two and the Courser waits a turn.",
      hand: ["Forest", "Necroblossom Snarl", "Llanowar Elves", "Centaur Courser"],
      turns: 2,
      expect: [{ play: "Necroblossom Snarl", on: 1 }, { cast: "Centaur Courser", by: 2 }],
    },
    {
      name: "fast land among the first three lands",
      why: "Blooming Marsh enters tapped as the fourth land, and Rumbling Baloth misses turn four.",
      hand: ["Forest", "Forest", "Forest", "Blooming Marsh", "Grizzly Bears", "Centaur Courser", "Rumbling Baloth"],
      turns: 4,
      expect: [{ play: "Blooming Marsh", by: 3 }, { cast: "Rumbling Baloth", by: 4 }],
    },
    {
      name: "check land after the basic that turns it on",
      why: "Mountain casts the Goblin, Forest the Bears, and the Grove enters untapped third for the Courser.",
      hand: ["Mountain", "Forest", "Sunpetal Grove", "Raging Goblin", "Grizzly Bears", "Centaur Courser"],
      turns: 3,
      expect: [{ cast: "Raging Goblin", on: 1 }, { cast: "Grizzly Bears", by: 2 }, { cast: "Centaur Courser", by: 3 }],
    },
    {
      name: "slow land on the turn with nothing to cast",
      why: "Deathcap Glade is tapped as the first land whatever happens; turn one has nothing to cast, so it costs nothing there.",
      hand: ["Forest", "Swamp", "Deathcap Glade", "Grizzly Bears", "Centaur Courser"],
      turns: 3,
      expect: [{ play: "Deathcap Glade", on: 1 }, { cast: "Grizzly Bears", by: 2 }, { cast: "Centaur Courser", by: 3 }],
    },
    {
      name: "battle land after two basics",
      why: "Canopy Vista enters untapped with two basics out: third, it casts the Courser on curve.",
      hand: ["Forest", "Plains", "Canopy Vista", "Llanowar Elves", "Grizzly Bears", "Centaur Courser", "Rumbling Baloth"],
      turns: 3,
      expect: [{ cast: "Llanowar Elves", on: 1 }, { cast: "Rumbling Baloth", by: 3 }],
    },
    {
      name: "plain tapped land on the turn with nothing to cast",
      why: "On two Forests with only a four-drop, the Guildgate now and the Forest next turn cast the Baloth on four lands.",
      board: ["Forest", "Forest"],
      hand: ["Forest", "Simic Guildgate", "Rumbling Baloth"],
      turns: 2,
      expect: [{ play: "Simic Guildgate", on: 1 }, { cast: "Rumbling Baloth", by: 2 }],
    },
    {
      name: "a land that makes no mana is not the first land",
      why: "Dark Depths first, with Forest and Cavern of Souls in hand, leaves one mana on turn two and the Gladewalker uncast (random pod 117, turn 4).",
      hand: ["Cavern of Souls", "Dark Depths", "Forest", "Guardian Gladewalker", "Return to Nature"],
      turns: 2,
      expect: [{ cast: "Guardian Gladewalker", by: 2 }],
    },
    {
      name: "shock land paid for when the mana is used",
      why: "Two life for a turn-one Llanowar Elves is a turn of mana all game.",
      hand: ["Stomping Ground", "Llanowar Elves", "Centaur Courser"],
      turns: 1,
      expect: [{ cast: "Llanowar Elves", on: 1 }],
    },
    {
      name: "three lands are not returned to hand to bounce one attacker for a turn",
      why: "Soratami Mirror-Mage's cost left Kilo's seat on no lands with eight cards in hand (random pod 501-504, turns 30-36). The 3/3 is back next turn; the lands take three.",
      board: ["Island", "Island", "Island", "Island", "Island", "Island", "Soratami Mirror-Mage"],
      hand: ["Island", "Island"],
      opponents: { bob: { board: ["Centaur Courser", "Forest", "Forest", "Forest"] } },
      turns: 2,
      round: 8,
      expect: [{ never: /Soratami Mirror-Mage: \{3\}/ }],
      known: "A land returned to hand is priced as a card",
    },
  ],
};
