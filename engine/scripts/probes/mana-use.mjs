// A turn's mana is used well: the casts that use it all, the order of casts
// that gets the whole hand out soonest, the mana rock or mana creature on the
// turn it brings the bigger spells a turn early, the land that pays a generic
// cost chosen so the next spell can still be cast, and nothing castable left
// in hand turn after turn. Plain creatures and a quiet table, so the only
// question is the mana. Her library is Colossal Dreadmaw (six mana), which no
// board here reaches unless it says so, so a draw rescues nothing.
//
// All clean on 2026-12-11. Also tried and passing, not kept: a three-mana rock
// (Manalith) over a three-drop with a five- and a six-drop behind it; the
// same four creatures cast over three turns with Craw Wurms and Serra Angels
// on every opposing board; Jade Mage's token ability taking six spare mana.

/** Every one of these is cast by her turn `turn`. */
const allCast = (names, turn) => names.map((name) => ({ cast: name, by: turn }));

export default {
  concept: "A turn's mana is spent on the casts that use the most of it, this turn and over the next",
  from: "the idle screen's findings (seats sitting on castable creatures); the bot-probe skill's untried family \"Mana use\"",
  boards: [
    {
      name: "two spells that use all the mana over one of them",
      why: "On five Forests the Bears and the Courser together cost five; either alone leaves a creature in hand and mana unused. The Dreadmaw can't be cast.",
      board: ["Forest", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Grizzly Bears", "Centaur Courser", "Colossal Dreadmaw"],
      round: 5,
      expect: allCast(["Grizzly Bears", "Centaur Courser"], 1),
    },
    {
      name: "two turns of four mana packed full",
      why: "Eight mana over two turns casts the two Bears and the Baloth (2 + 2, then 4, or the other way round). The Courser first wastes a mana each turn and leaves a creature more in hand.",
      board: ["Forest", "Forest", "Forest", "Forest"],
      hand: ["Grizzly Bears", "Runeclaw Bear", "Centaur Courser", "Rumbling Baloth"],
      turns: 2,
      round: 4,
      expect: allCast(["Grizzly Bears", "Runeclaw Bear", "Rumbling Baloth"], 2),
    },
    {
      name: "the bigger spell first when only one fits",
      why: "Four lands now, five next turn: the Baloth now and the Courser with the Bears next turn is all three; the Courser or the Bears now leaves one of them in hand after turn two.",
      board: ["Forest", "Forest", "Forest", "Forest"],
      hand: ["Rumbling Baloth", "Centaur Courser", "Grizzly Bears"],
      draws: ["Forest"],
      turns: 2,
      round: 4,
      expect: allCast(["Rumbling Baloth", "Centaur Courser", "Grizzly Bears"], 2),
    },
    {
      name: "a mana rock on turn two for the four-drop on turn three",
      why: "Mind Stone on two lands casts the Baloth on three and the Spined Wurm on four, every mana used; the Bears instead puts both a turn back and wastes a mana on the turn the Stone is cast.",
      board: ["Forest"],
      hand: ["Forest", "Forest", "Forest", "Mind Stone", "Grizzly Bears", "Rumbling Baloth", "Spined Wurm"],
      turns: 3,
      round: 2,
      expect: [{ cast: "Mind Stone", on: 1 }, { cast: "Rumbling Baloth", by: 2 }, { cast: "Spined Wurm", by: 3 }],
    },
    {
      name: "a mana creature over the two-drop for the four-drop next turn",
      why: "On two lands, Llanowar Elves (not the Bears) casts the Baloth on three lands and the Spined Wurm on four: ten mana of creatures by turn three against seven.",
      board: ["Forest"],
      hand: ["Forest", "Forest", "Forest", "Llanowar Elves", "Grizzly Bears", "Rumbling Baloth", "Spined Wurm"],
      turns: 3,
      round: 2,
      expect: [{ cast: "Llanowar Elves", on: 1 }, { cast: "Rumbling Baloth", by: 2 }, { cast: "Spined Wurm", by: 3 }],
    },
    {
      name: "the generic cost is paid with the land the other spell doesn't need",
      why: "Goblin Piker ({1}{R}) on the two Mountains leaves the Forest for Llanowar Elves; a Forest spent on the Piker leaves the Elves in hand.",
      board: ["Forest", "Mountain", "Mountain"],
      hand: ["Goblin Piker", "Llanowar Elves"],
      round: 3,
      expect: allCast(["Goblin Piker", "Llanowar Elves"], 1),
    },
    {
      name: "the dual land is kept for the colour only it makes",
      why: "Taiga is the only green source: Raging Goblin ({R}) on the Mountain and Llanowar Elves ({G}) on the Taiga casts both; the Goblin on the Taiga strands the Elves.",
      board: ["Taiga", "Mountain"],
      hand: ["Raging Goblin", "Llanowar Elves"],
      round: 2,
      expect: allCast(["Raging Goblin", "Llanowar Elves"], 1),
    },
    {
      name: "a mana sink takes what the spell leaves, not the spell's mana",
      why: "Seven Forests: the Baloth (four) and one Saproling from Jade Mage ({2}{G}) use all seven. Two Saprolings first leave the Baloth in hand.",
      board: ["Forest", "Forest", "Forest", "Forest", "Forest", "Forest", "Forest", "Jade Mage"],
      hand: ["Rumbling Baloth"],
      round: 7,
      expect: [{ cast: "Rumbling Baloth", on: 1 }, { activate: "Jade Mage", on: 1 }],
    },
    {
      name: "no creature left in hand after three turns of enough mana",
      why: "Four lands and eleven mana of creatures: three turns cast all four in any order that casts something each turn. A creature still in hand is mana that was left unused.",
      board: ["Forest", "Forest", "Forest"],
      hand: ["Forest", "Grizzly Bears", "Runeclaw Bear", "Centaur Courser", "Rumbling Baloth"],
      turns: 3,
      round: 4,
      expect: allCast(["Grizzly Bears", "Runeclaw Bear", "Centaur Courser", "Rumbling Baloth"], 3),
    },
  ],
};
