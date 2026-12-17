// A planeswalker is used: an ability every turn it has one, the one that
// kills a player when there is one, and an ability the turn it lands.
// Siblings of Jace, Multiverse Architect's -3 never used (2026-11-25) and of
// the planeswalker valued without the ability it would use the turn it lands
// (BACKLOG "Bots", 2026-11-16).
//
// Also tried on 2026-12-11 and passing, left out to keep the file short:
// Elspeth, Sun's Champion's +1 on each of two turns and her -3 into four Craw
// Wurms; three walkers each used in one turn; Chandra Nalaar's -X sized to
// kill the one blocker for a lethal attack, and her -8 on the third turn at a
// player on 10; Gideon Jura's 0 and an attack at a player on 6; Elspeth cast
// before a Colossal Dreadmaw; Saheeli, the Gifted as the commander
// (commander.mjs); a walker's defender blocking for it on an opponent's turn.
//
// Dropped as taste: Liliana of the Veil's +1 with one card in her own hand
// and none in theirs (her only card for a loyalty); Garruk Wildspeaker's +1
// twice toward an Overrun (a two-turn plan against three more Beasts).

const activations = (run, card, own) =>
  run.moves.filter((m) => m.type === "activate-ability" && m.card === card && (own === undefined || m.own === own));

const used = (card, own) => (run) => ({
  passed: activations(run, card, own).length > 0,
  detail: `a ${card} ability on her turn ${own}`,
});

export default {
  concept: "A planeswalker's loyalty ability is used every turn, and the one that kills a player is the one used",
  from: "docs/bot-misplays.md 2026-11-25 (Jace, Multiverse Architect), BACKLOG 2026-11-16 (Saheeli, the Gifted)",
  boards: [
    {
      name: "a walker cast before the creature beside it, and used both turns",
      why: "Garruk Wildspeaker first is a Beast this turn and another the next, with the Baloth cast then; the Baloth first is a Beast fewer. Untapping two lands for the Dreadmaw drawn is as good.",
      board: ["Forest", "Forest", "Forest", "Forest"],
      hand: ["Garruk Wildspeaker", "Rumbling Baloth"],
      turns: 2,
      round: 5,
      expect: [used("Garruk Wildspeaker", 1), used("Garruk Wildspeaker", 2), { controls: /^(Rumbling Baloth|Colossal Dreadmaw)$/ }],
    },
    {
      name: "the minus that kills a player",
      why: "Bob is on 3: Ajani Vengeant's -2 is three damage at him. At the Bears, or the +1, he lives.",
      board: ["Ajani Vengeant", "Mountain", "Plains"],
      hand: [],
      opponents: { bob: { life: 3, board: ["Grizzly Bears"] } },
      round: 8,
      expect: [{ dead: "bob" }],
    },
    {
      name: "the plus that makes the attack lethal",
      why: "Bob is on 5 behind a Craw Wurm: Elspeth, Knight-Errant's second +1 makes the Bears a 5/5 flier. The Soldier instead and he lives.",
      board: ["Elspeth, Knight-Errant", "Grizzly Bears", "Plains", "Plains"],
      hand: [],
      opponents: { bob: { life: 5, board: ["Craw Wurm"] } },
      round: 8,
      expect: [{ dead: "bob" }],
    },
    {
      name: "the minus that sets up the kill, at the player with no blockers",
      why: "Sorin Markov's -3 puts Carol on 10 and two Dreadmaws are twelve at her empty board; Bob and Dave have two Wurms each to block.",
      board: ["Sorin Markov", "Colossal Dreadmaw", "Colossal Dreadmaw", "Swamp", "Swamp"],
      hand: [],
      opponents: { bob: { board: ["Craw Wurm", "Craw Wurm"] }, dave: { board: ["Craw Wurm", "Craw Wurm"] } },
      round: 8,
      expect: [{ dead: "carol" }],
    },
    {
      name: "a 1/1 turned into the library's 6/6 within two turns",
      why: "Jace, Multiverse Architect's -3 exiles the Llanowar Elves for the first creature down a library of Colossal Dreadmaws.",
      board: ["Jace, Multiverse Architect", "Llanowar Elves", "Island", "Swamp", "Mountain", "Plains"],
      hand: [],
      turns: 2,
      round: 8,
      expect: [used("Jace, Multiverse Architect", 1), used("Jace, Multiverse Architect", 2), { controls: "Colossal Dreadmaw" }],
    },
    {
      // No opponent has a permanent on her first turn here (the harness
      // clears the table), so Ajani's +1 ("target permanent doesn't untap
      // during its controller's next untap step") can only be aimed at her
      // own: Ajani himself, which costs nothing, or one of the four lands she
      // tapped for him. The -2 at a player is as good. With an opponent's
      // Forest to aim at the same board passes (both turns' +1 go at it).
      // Tamiyo, the Moon Sage's +1 does the same to her own Island.
      name: "a plus with only her own permanents to aim at doesn't freeze her land",
      why: "Ajani Vengeant's +1 on one of her four lands leaves three next turn, and the Hill Giant in hand costs four.",
      board: ["Plains", "Plains", "Mountain", "Mountain"],
      hand: ["Ajani Vengeant", "Hill Giant"],
      turns: 2,
      round: 5,
      expect: [{ cast: "Ajani Vengeant", on: 1 }, { cast: "Hill Giant", by: 2 }],
    },
  ],
};
