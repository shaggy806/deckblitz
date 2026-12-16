// Cards the bots hold however right the board is, each on a board where a
// decent player casts it at once: what the card census of 2026-12-16 left
// over, once boards with nothing for the card to do were ruled out.

const rep = (n, card) => Array(n).fill(card);
const casts = (name) => (run) => {
  const at = run.moves.find((m) => m.type === "cast-spell" && m.text.includes(name));
  return { passed: at !== undefined, detail: at === undefined ? `${name} was never cast` : `cast ${name}` };
};
/** Bob, five lands and nothing else out, with a board wipe in hand. */
const wiper = { bob: { board: rep(5, "Plains"), hand: ["Wrath of God"] } };
const PHASED = "A phased-out permanent counts as lost";
const MANY = "How many to sacrifice is asked as none or all";

export default {
  concept: "A card that is plainly right is cast",
  from: "the card census's second look, 2026-12-16 (docs/plans/bot-card-census.md)",
  boards: [
    {
      name: "Teferi's Protection answers a board wipe",
      why: "Everything phases out, lands and all, and is back at our untap. The look-ahead ends as the next turn begins, Carol's, and sees a board lost; with Bob sitting right before us it gets this right.",
      board: [...rep(5, "Plains"), "Serra Angel", "Sun Titan", "Baneslayer Angel"],
      hand: ["Teferi's Protection"],
      opponents: wiper,
      players: 3,
      round: 8,
      expect: [casts("Teferi's Protection")],
      known: PHASED,
    },
    {
      name: "Clever Concealment answers a board wipe",
      why: "The same for nonland permanents only.",
      board: [...rep(5, "Plains"), "Serra Angel", "Sun Titan", "Baneslayer Angel"],
      hand: ["Clever Concealment"],
      opponents: wiper,
      players: 3,
      round: 8,
      expect: [casts("Clever Concealment")],
      known: PHASED,
    },
    {
      name: "Distant Melody with six Goblins draws six",
      why: "The type named is the commonest in the library, the hand and every board together, not the one this card counts.",
      board: [...rep(6, "Island"), ...rep(6, "Raging Goblin")],
      hand: ["Distant Melody"],
      round: 6,
      expect: [casts("Distant Melody")],
      known: "The creature type named isn't the one the card counts",
    },
    {
      name: "Scapeshift with Avenger of Zendikar out",
      why: "Nine lands for nine: every Plant grows nine times. Each look ahead sacrifices none.",
      board: [...rep(9, "Forest"), "Avenger of Zendikar", "Llanowar Elves"],
      hand: ["Scapeshift"],
      library: "Forest",
      round: 9,
      expect: [casts("Scapeshift")],
      known: MANY,
    },
    {
      name: "Reprocess with fourteen lands and an empty hand",
      why: "Half the lands are seven cards. The answers compared are none and all.",
      board: rep(14, "Swamp"),
      hand: ["Reprocess"],
      round: 12,
      expect: [casts("Reprocess")],
      known: MANY,
    },
    {
      name: "Minds Aglow with nine lands",
      why: "Eight more mana is eight cards. The look-ahead pays nothing, so nobody draws.",
      board: rep(9, "Island"),
      hand: ["Minds Aglow"],
      round: 8,
      expect: [casts("Minds Aglow")],
      known: "Join forces is paid nothing",
    },
    {
      name: "Vision of Love with spare lands in hand",
      why: "A spare land for two cards. Asked as a \"you may\", it is declined.",
      board: rep(7, "Mountain"),
      hand: ["Vision of Love", "Mountain", "Mountain", "Mountain"],
      round: 7,
      expect: [casts("Vision of Love")],
      known: "A \"you may discard, if you do draw\" is declined",
    },
    {
      name: "Dina's Guidance finds a creature for the hand",
      why: "Hand or graveyard: the answer is always the graveyard.",
      board: [...rep(5, "Forest"), ...rep(4, "Swamp")],
      hand: ["Dina's Guidance"],
      round: 8,
      expect: [casts("Dina's Guidance")],
      known: "\"Hand or graveyard\" is answered graveyard",
    },
    {
      name: "Mishra's Bauble is a free card",
      why: "It costs nothing and draws. In play it is worth what it was in hand, a tie, and the draw comes after the look-ahead ends.",
      board: rep(4, "Plains"),
      hand: ["Mishra's Bauble"],
      round: 4,
      expect: [casts("Mishra's Bauble")],
      known: "A trade of like for like is a tie, and passing wins it",
    },
    {
      name: "Akroan Horse given to an opponent",
      why: "Three Soldiers a turn for four mana. The Horse is priced as a creature handed over, and the Soldiers come after the look-ahead ends.",
      board: rep(6, "Mountain"),
      hand: ["Akroan Horse"],
      round: 5,
      expect: [casts("Akroan Horse")],
      known: "A gift to an opponent is priced as theirs",
    },
    {
      name: "Painful Truths is paid for with three colours",
      why: "Three cards for three life. It is cast, and the mana is taken from two colours.",
      board: ["Swamp", "Swamp", "Island", "Forest", "Plains"],
      hand: ["Painful Truths"],
      round: 5,
      orders: false,
      expect: [casts("Painful Truths"), (run) => {
        const held = run.state.players[run.me].life;
        return { passed: held === 37, detail: `at ${held} life of 40` };
      }],
      known: "Converge is paid with whatever colours come first",
    },
  ],
};
