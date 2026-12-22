// What sixteen games of complex decks raised, read turn by turn (2026-12-22,
// EDHREC's average decks, seeds 1 to 3): each board the smallest one that asks
// the same thing.

/** The others with cards in hand: what a counterspell is held for is read off them. */
const FULL = ["Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm", "Craw Wurm"];
const HANDS = { bob: { hand: FULL }, carol: { hand: FULL }, dave: { hand: FULL } };

const gone = (name, who) => (run) => {
  const left = run.state.zones.shared.battlefield.filter((id) => run.state.objects[id].cardName === name && run.state.objects[id].controller === who);
  return { passed: left.length === 0, detail: `${who} has ${left.length} ${name}` };
};

export default {
  concept: "Plays the games read by eye got wrong, one board each",
  from: "docs/bot-misplays.md 2026-12-22 (games read by eye)",
  boards: [
    {
      name: "Hullbreaker Horror's bounce is taken",
      why: "Every spell returns a permanent for free: it was declined twice in a turn, a tie with doing nothing.",
      board: ["Hullbreaker Horror", "Island", "Island", "Island"],
      hand: ["Divination"],
      opponents: { bob: { board: ["Craw Wurm"] } },
      round: 6,
      expect: [{ cast: "Divination", on: 1 }, gone("Craw Wurm", "bob")],
    },
    {
      name: "a spell cast in answer saves the Horror",
      why: "Beast Within in answer to Murder: the Horror's trigger returns Murder. It was held for its target's attack, 128 points worse.",
      board: ["Hullbreaker Horror", "Forest", "Forest", "Forest"],
      hand: ["Beast Within"],
      opponents: { bob: { board: ["Swamp", "Swamp", "Swamp"], hand: ["Murder"] } },
      round: 6,
      expect: [{ cast: "Beast Within" }, { move: /Return target spell you don't control/ }],
    },
    {
      name: "Cyclonic Rift isn't for a Land Tax",
      why: "Its overload wins games; two mana for a one-drop that comes back next turn spends it for nothing.",
      board: ["Island", "Island"],
      hand: ["Cyclonic Rift", "Island"],
      opponents: { bob: { board: ["Land Tax", "Plains"] } },
      round: 2,
      turns: 2,
      expect: [{ never: /Cyclonic Rift/ }],
    },
    {
      name: "a fetch land is the land it finds",
      why: "Misty Rainforest casts the Courser this turn; the Tower enters tapped and casts nothing.",
      board: ["Forest", "Forest"],
      hand: ["Raffine's Tower", "Misty Rainforest", "Centaur Courser"],
      draws: ["Colossal Dreadmaw", "Forest", "Island"],
      round: 3,
      expect: [{ cast: "Centaur Courser", on: 1 }],
    },
    {
      name: "a channel land goes down after the basic",
      why: "Otawara in hand is a bounce spell; on the battlefield it is an Island.",
      board: [],
      hand: ["Island", "Otawara, Soaring City"],
      round: 1,
      turns: 2,
      expect: [{ play: "Island", on: 1 }],
    },
    {
      name: "the untapped land that puts Counterspell up",
      why: "Island makes {U}{U}; the Temple enters tapped and leaves one.",
      board: ["Island"],
      hand: ["Temple of Mystery", "Island", "Counterspell"],
      opponents: HANDS,
      round: 2,
      expect: [{ play: "Island", on: 1 }],
    },
    {
      name: "a tapped land first, when what is held needs another colour",
      why: "A Forest holds up no Offer: the Triome is the free play of turn one.",
      board: [],
      hand: ["Forest", "Zagoth Triome", "An Offer You Can't Refuse"],
      opponents: HANDS,
      round: 1,
      expect: [{ play: "Zagoth Triome", on: 1 }],
    },
    {
      name: "and when what is held needs two of them",
      why: "Tower and Passage hold up no Counterspell, whatever they add up to.",
      board: ["Island"],
      hand: ["Temple of Mystery", "Forest", "Counterspell"],
      opponents: HANDS,
      round: 2,
      expect: [{ play: "Temple of Mystery", on: 1 }],
    },
    {
      name: "a one-drop on turn one, not An Offer held up",
      why: "Nobody has a spell worth an Offer on turn one, and it gives two Treasures.",
      board: [],
      hand: ["Island", "Triton Shorestalker", "An Offer You Can't Refuse"],
      opponents: HANDS,
      round: 1,
      expect: [{ cast: "Triton Shorestalker", on: 1 }],
    },
    {
      name: "the turn's mana waits while our own spell resolves",
      why: "Swords in answer to nothing, over Sauron's trigger from our Birds, left the Rhystic Study uncast.",
      board: ["Plains", "Island", "Island", "Forest"],
      hand: ["Birds of Paradise", "Rhystic Study", "Swords to Plowshares"],
      opponents: { bob: { board: ["Sauron, the Dark Lord"] }, carol: { board: ["Thrasios, Triton Hero"] } },
      round: 5,
      expect: [{ cast: "Rhystic Study", on: 1 }],
    },
    {
      name: "Lightning Greaves on the fresh creature, into an open player",
      why: "{0} for three damage.",
      board: ["Forest", "Forest", "Forest", "Lightning Greaves"],
      hand: ["Centaur Courser"],
      round: 4,
      expect: [{ attack: /Centaur Courser/, on: 1 }],
    },
    {
      name: "a scry keeps Sol Ring",
      why: "Two mana a turn from the next turn on, over a six-drop.",
      board: ["Island", "Island", "Island", "Island"],
      hand: ["Opt"],
      draws: ["Sol Ring"],
      round: 4,
      expect: [{ controls: "Sol Ring" }],
    },
    {
      name: "Buried Alive buries three",
      why: "Three creature cards for the same three mana.",
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp"],
      hand: ["Buried Alive", "Reanimate"],
      draws: ["Swamp", "Craw Wurm", "Shivan Dragon", "Serra Angel"],
      round: 5,
      expect: [
        (run) => {
          const n = run.moves.filter((m) => /chosen/.test(m.text)).map((m) => m.text);
          const names = (n[0] ?? "").match(/\[(.*)\]/)?.[1].split(", ") ?? [];
          return { passed: names.length === 3, detail: `chose ${n[0] ?? "nothing"}` };
        },
      ],
    },
    {
      name: "a land to hand is this turn's land drop",
      why: "Stuck on three lands with no land in hand, Aang's Journey finds the fourth; it scored under passing.",
      board: ["Forest", "Forest", "Forest"],
      hand: ["Aang's Journey", "Craw Wurm"],
      draws: ["Colossal Dreadmaw", "Forest"],
      round: 4,
      expect: [{ cast: "Aang's Journey", on: 1 }, { play: "Forest", on: 1 }],
    },
    {
      name: "a flash creature comes at the end of the turn before ours",
      why: "On our own turn it taps us out under the Counterspell; at the last end step it costs nothing.",
      board: ["Island", "Island", "Island", "Island", "Island", "Island", "Island", "Island"],
      hand: ["Hullbreaker Horror", "Counterspell"],
      opponents: HANDS,
      round: 7,
      expect: [
        { cast: "Hullbreaker Horror" },
        (run) => {
          const cast = run.moves.find((m) => m.type === "cast-spell" && m.card === "Hullbreaker Horror");
          return { passed: cast !== undefined && cast.active !== run.me, detail: `cast in ${cast?.active ?? "no"}'s ${cast?.step ?? "turn"}` };
        },
      ],
    },
    {
      name: "the clone without flash first",
      why: "The same clone for the same four mana: Stunt Double is as good at the end of a later turn, Vizier of Many Faces is not.",
      board: ["Island", "Island", "Island", "Island"],
      hand: ["Stunt Double", "Vizier of Many Faces"],
      opponents: { bob: { board: ["Serra Angel"] } },
      round: 4,
      expect: [{ cast: "Vizier of Many Faces", on: 1 }],
    },
    {
      name: "a flash creature isn't held at the price of a card",
      why: "Eight cards in hand: held through the turn with its mana, something is discarded.",
      board: ["Island", "Island", "Island", "Island"],
      hand: ["Stunt Double", "Craw Wurm", "Shivan Dragon", "Colossal Dreadmaw", "Serra Angel", "Vorstclaw", "Terra Stomper"],
      draws: ["Craw Wurm"],
      opponents: { bob: { board: ["Serra Angel"] } },
      round: 4,
      expect: [{ cast: "Stunt Double", on: 1 }],
    },
    {
      name: "Sol Ring first, out of a full hand",
      why: "It pays for itself this turn and casts the Sentinel beside both four-drops; behind them it was discarded.",
      board: ["Plains", "City of Brass", "Savannah", "Scrubland", "Tundra", "Bayou", "Swamp", "Plateau"],
      hand: ["Queen Marchesa", "Sol Ring", "Swiftfoot Boots", "Training Grounds", "Esper Sentinel", "Humble Defector", "Master of Ceremonies", "Selvala, Explorer Returned", "Lotho, Corrupt Shirriff", "Lightning Greaves"],
      opponents: { bob: { board: ["Craw Wurm"] }, carol: { board: ["Serra Angel"] } },
      round: 7,
      expect: [{ cast: "Sol Ring", on: 1 }, { cast: "Queen Marchesa", on: 1 }],
    },
    {
      name: "the team attacks, not tapped to make a fresh creature fly",
      why: "Mothdust Changeling came down this turn and can't attack: tapping Slither Blade and Yuriko for its flying throws two hits away.",
      board: ["Island", "Yuriko, the Tiger's Shadow", "Slither Blade", "Ingenious Infiltrator"],
      hand: ["Mothdust Changeling"],
      opponents: { bob: { life: 10 }, carol: { life: 22 } },
      round: 5,
      expect: [{ attack: /Slither Blade/, on: 1 }, { attack: /Yuriko/, on: 1 }, { never: /Mothdust Changeling: Tap/ }],
    },
    {
      name: "Consecrated Sphinx, with Sheoldred across",
      why: "Its draws are a \"may\": taken to death in every look ahead, the Sphinx was never cast.",
      board: ["Island", "Island", "Island", "Island", "Island", "Island"],
      hand: ["Consecrated Sphinx"],
      opponents: { bob: { board: ["Sheoldred, the Apocalypse"] } },
      round: 6,
      expect: [{ cast: "Consecrated Sphinx", on: 1 }],
    },
    {
      name: "Beast Within waits a turn for the bigger thing",
      why: "Bob's Phyrexian Arena now, or Dave's Griselbrand two turns on, before our own turn comes: one card for the better of them.",
      board: ["Forest", "Forest", "Forest"],
      hand: ["Beast Within"],
      opponents: { bob: { board: ["Phyrexian Arena"] }, dave: { board: ["Griselbrand"] } },
      round: 6,
      expect: [
        (run) => {
          const cast = run.moves.find((m) => m.type === "cast-spell" && m.card === "Beast Within");
          return { passed: cast?.active === "dave", detail: `cast in ${cast?.active ?? "no"}'s turn: ${cast?.text ?? ""}` };
        },
      ],
    },
    {
      name: "a kill in hand is cast while Fire Lord Azula attacks",
      why: "She copies it then and at no other time: two creatures for one Murder.",
      board: ["Swamp", "Swamp", "Swamp", "Fire Lord Azula"],
      hand: ["Murder"],
      opponents: { bob: { board: ["Serra Angel"] }, carol: { board: ["Shivan Dragon"] } },
      round: 6,
      expect: [
        { attack: /Fire Lord Azula/, on: 1 },
        (run) => {
          const cast = run.moves.find((m) => m.type === "cast-spell" && m.card === "Murder");
          return { passed: cast?.active === run.me && cast.step.startsWith("declare"), detail: `cast in ${cast?.active ?? "no"}'s ${cast?.step ?? "turn"}` };
        },
      ],
    },
    {
      name: "an overloaded Cyclonic Rift comes right before our turn",
      why: "Sent back in our own main phase, the table has it all out again by our next one.",
      board: ["Island", "Island", "Island", "Island", "Island", "Island", "Island"],
      hand: ["Cyclonic Rift"],
      opponents: { bob: { board: ["Serra Angel", "Sol Ring"] }, carol: { board: ["Shivan Dragon", "Sol Ring"] }, dave: { board: ["Craw Wurm", "Sol Ring"] } },
      round: 6,
      expect: [
        (run) => {
          const cast = run.moves.find((m) => m.type === "cast-spell" && m.card === "Cyclonic Rift");
          return { passed: cast?.active === "dave" && cast.step === "end", detail: `cast in ${cast?.active ?? "no"}'s ${cast?.step ?? "turn"}` };
        },
      ],
    },
  ],
};
