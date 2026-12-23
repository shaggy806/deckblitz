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

export default {
  concept: "A card that is plainly right is cast",
  from: "the card census's second look, 2026-12-16 (docs/plans/bot-card-census.md)",
  boards: [
    {
      name: "Teferi's Protection answers a board wipe",
      why: "Everything phases out, lands and all, and is back at our untap. The look-ahead ends as the next turn begins, Carol's, and saw a board lost (fixed 2026-12-16).",
      board: [...rep(5, "Plains"), "Serra Angel", "Sun Titan", "Baneslayer Angel"],
      hand: ["Teferi's Protection"],
      opponents: wiper,
      players: 3,
      round: 8,
      expect: [casts("Teferi's Protection")],
    },
    {
      name: "idle mana takes ice off Dark Depths",
      why: "Six Swamps and nothing to cast: two counters a turn, and five turns to a 20/20.",
      board: [...rep(6, "Swamp"), "Dark Depths"],
      hand: [],
      round: 8,
      expect: [{ activate: "Dark Depths" }],
    },
    {
      name: "but not before the creature the mana casts",
      why: "Five Swamps cast Sengir Vampire or take one counter off: the Vampire.",
      board: [...rep(5, "Swamp"), "Dark Depths"],
      hand: ["Sengir Vampire"],
      round: 8,
      expect: [casts("Sengir Vampire")],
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
    },
    {
      name: "Distant Melody with six Goblins draws six",
      why: "The type named was the commonest in the library, the hand and every board together, not the one this card counts.",
      board: [...rep(6, "Island"), ...rep(6, "Raging Goblin")],
      hand: ["Distant Melody"],
      round: 6,
      expect: [casts("Distant Melody")],
    },
    {
      name: "Scapeshift with Rampaging Baloths out",
      why: "A 4/4 for every land that comes back. Each look ahead sacrificed none.",
      board: [...rep(9, "Forest"), "Rampaging Baloths"],
      hand: ["Scapeshift"],
      library: "Forest",
      round: 9,
      expect: [casts("Scapeshift")],
    },
    {
      name: "Scapeshift with six lands and Rampaging Baloths",
      why: "Seven lands were kept from every sacrifice, these too, though all of them come straight back.",
      board: [...rep(6, "Forest"), "Rampaging Baloths"],
      hand: ["Scapeshift"],
      library: "Forest",
      round: 6,
      expect: [casts("Scapeshift")],
    },
    {
      name: "Reprocess with fourteen lands and an empty hand",
      why: "Half the lands are seven cards. The answers compared were none and all.",
      board: rep(14, "Swamp"),
      hand: ["Reprocess"],
      round: 12,
      expect: [casts("Reprocess")],
    },
    {
      name: "Vision of Love with spare lands in hand",
      why: "A spare land for two cards. Asked as a \"you may\", it was declined.",
      board: rep(7, "Mountain"),
      hand: ["Vision of Love", "Mountain", "Mountain", "Mountain"],
      round: 7,
      expect: [casts("Vision of Love")],
    },
    {
      name: "Dina's Guidance finds a creature for the hand",
      why: "Hand or graveyard: the answer was always the graveyard.",
      board: [...rep(5, "Forest"), ...rep(4, "Swamp")],
      hand: ["Dina's Guidance"],
      round: 8,
      expect: [casts("Dina's Guidance")],
    },
    {
      name: "Mishra's Bauble is a free card",
      why: "It costs nothing and draws. In play it was worth what it was in hand, a tie.",
      board: rep(4, "Plains"),
      hand: ["Mishra's Bauble"],
      round: 4,
      expect: [casts("Mishra's Bauble")],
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
      why: "Three cards for three life. The mana was taken from two colours.",
      board: ["Swamp", "Swamp", "Island", "Forest", "Plains"],
      hand: ["Painful Truths"],
      round: 5,
      orders: false,
      expect: [casts("Painful Truths"), (run) => {
        const held = run.state.players[run.me].life;
        return { passed: held === 37, detail: `at ${held} life of 40` };
      }],
    },
  ],
};
