// A payoff that does nothing to the board the turn it lands, beside a body:
// with what feeds it already there, the payoff is the better card. From the
// random-deck survey of 2026-12-14 (`docs/bot-gaps.md`, "The bots read their
// deck's payoffs and enablers"): Aang's seat held Caretaker's Talent from turn
// 16 to the game's end on turn 40 with a token made most turns. On these
// boards v2 casts it (first, with a token maker out; on the third turn of the
// survey's own board), so that game was each turn's mana going to the biggest
// thing that fit, not the Talent misjudged. The boards stay as the check a
// change to how payoffs are valued must not break.

const hasNoTalentHeld = { cast: "Caretaker's Talent", by: 3 };

export default {
  concept: "A payoff with no body of its own is cast while the board already feeds it, not held for bodies",
  from: "docs/bot-gaps.md, the random-deck survey of 2026-12-14 (random:205-208 seed 1, Aang's seat)",
  boards: [
    {
      name: "card draw for tokens before a vanilla body, a token maker in play",
      why: "Assemble the Legion makes tokens every upkeep, so Caretaker's Talent draws a card a turn from the turn it lands; the Courser is three power. One a turn on three lands: the Talent first is a card more.",
      board: ["Plains", "Plains", "Forest", "Assemble the Legion"],
      hand: ["Caretaker's Talent", "Centaur Courser"],
      turns: 2,
      round: 6,
      expect: [{ before: ["Caretaker's Talent", "Centaur Courser"] }, { cast: "Caretaker's Talent", on: 1 }],
    },
    {
      name: "the same hand with nothing making tokens: both still come down",
      why: "The control. With no token in sight the Talent does nothing yet, and v2 casts it first all the same (2026-12-14): it isn't a card the bot undervalues. Either order ends on the same board, so only that neither is held is checked.",
      board: ["Plains", "Plains", "Forest"],
      hand: ["Caretaker's Talent", "Centaur Courser"],
      turns: 2,
      round: 6,
      expect: [{ cast: "Caretaker's Talent", by: 2 }, { cast: "Centaur Courser", by: 2 }],
    },
    {
      name: "the survey's board: the Talent comes down within three turns",
      why: "Digsite Engineer makes a Construct for {2} with each artifact spell, and Aang's seat cast bodies for six turns with the Talent in hand. Three turns, a land each: the Talent is cast on one of them.",
      board: ["Plains", "Plains", "Plains", "Plains", "Plains", "Digsite Engineer"],
      hand: ["Caretaker's Talent", "Chief of the Foundry", "Harmonious Archon", "Constricting Sliver", "Heliod, God of the Sun"],
      draws: ["Plains", "Plains", "Master Splicer"],
      turns: 3,
      round: 7,
      expect: [hasNoTalentHeld],
    },
    {
      name: "card draw for tokens before the creature that makes them (an EDHREC average deck's turn)",
      why: "A second Hare Apparent makes a Rabbit as it enters, and Caretaker's Talent draws for it only if it is already there. Five lands pay for both either way: the Talent first is a card. Baylen's seat cast the Hare first (the average deck, pod 2 seed 1 turn 21).",
      board: ["Plains", "Plains", "Plains", "Forest", "Forest", "Hare Apparent"],
      hand: ["Hare Apparent", "Caretaker's Talent"],
      round: 6,
      expect: [{ before: ["Caretaker's Talent", "Hare Apparent"] }, { cast: "Hare Apparent", on: 1 }],
    },
    {
      name: "card draw for deaths before the creature that makes everyone sacrifice",
      why: "Merciless Executioner makes each player sacrifice a creature as it enters, and Morbid Opportunist draws for it only if it is already there. Six lands pay for both: the Opportunist first is a card. Sephiroth's seat cast the Executioner first (the average deck, pod 7 seed 1 turn 28).",
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Reassembling Skeleton"],
      hand: ["Merciless Executioner", "Morbid Opportunist"],
      opponents: { bob: { board: ["Grizzly Bears"] }, carol: { board: ["Grizzly Bears"] }, dave: { board: ["Grizzly Bears"] } },
      round: 7,
      expect: [{ before: ["Morbid Opportunist", "Merciless Executioner"] }, { cast: "Merciless Executioner", on: 1 }],
    },
  ],
};
