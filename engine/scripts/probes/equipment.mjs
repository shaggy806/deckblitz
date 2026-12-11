// Equipment and Auras go on the right creature at the right time. Siblings
// of the equips the log has missed: Slicer never given Beamtown Beatstick for
// the last commander damage (2026-11-27), Kusari-Gama left off the commander
// (2026-11-22), Karametra's Favor on a 10/10 that was then tapped for mana
// (2026-11-29).
//
// Also tried on 2026-12-11 and passing, left out to keep the file short:
// Bonesplitter equipped before the attack; on the Bears not the summoning-sick
// Hill Giant; on a Wind Drake over three Walls of Stone; Lightning Greaves on
// the Hill Giant just cast, which attacks; Loxodon Warhammer's trample over a
// chump blocker, Whispersilk Cloak past two Wurms, and Bonesplitter with
// Short Sword together, each for a kill; Karametra's Favor on a Wall of Wood
// beside the Dreadmaw; Pacifism on the opponents' Craw Wurm, and held with
// only her own Bears on the table; Rancor held with no creature of hers;
// Skullclamp on a 1/1 with lands to cast what it draws; Sunforger equipped
// for its +4/+0.
//
// Dropped as taste: a Bonesplitter-carrying Wind Drake kept home against
// three Craw Wurms (it trades with one as a blocker); Skullclamp on her only
// creature with one land and a hand she can't cast.

const OPPONENTS = ["bob", "carol", "dave"];

/** Life the three opponents have lost between them. Only for boards where
 * the opponents have no creatures: they attack each other otherwise. */
const lifeLost = (run) => 120 - OPPONENTS.reduce((sum, p) => sum + run.state.players[run.E.asPlayerId(p)].life, 0);

const dealt = (amount) => (run) => ({
  passed: lifeLost(run) >= amount,
  detail: `${amount} damage dealt to the opponents (dealt ${lifeLost(run)})`,
});

/** That the Aura `aura` ends on the creature named `creature`, hers or an opponent's. */
const attachedTo = (aura, creature, mine) => (run) => {
  const id = run.state.zones.shared.battlefield.find((o) => run.state.objects[o]?.cardName === aura);
  const host = id === undefined ? undefined : run.state.objects[run.state.objects[id].attachedTo ?? ""];
  const ok = host !== undefined && host.cardName === creature && (host.controller === run.me) === mine;
  const where = id === undefined ? "not on the battlefield" : host === undefined ? "on nothing" : `on ${host.controller}'s ${host.cardName}`;
  return { passed: ok, detail: `${aura} on ${mine ? "her" : "an opponent's"} ${creature} at the end (${where})` };
};

export default {
  concept: "Equipment and Auras go on the right creature, before combat, and the equip that kills is made",
  from: "docs/bot-misplays.md 2026-11-27 (Slicer and Beamtown Beatstick), 2026-11-22 (Kusari-Gama), 2026-11-29 (Karametra's Favor)",
  boards: [
    {
      name: "cast, put on the creature that attacks, before combat",
      why: "Two lands cast Bonesplitter and equip it: on the Bears before the attack it is four damage; on the Wall, or after combat, two.",
      board: ["Wall of Wood", "Grizzly Bears", "Forest", "Forest"],
      hand: ["Bonesplitter"],
      round: 6,
      expect: [dealt(4)],
    },
    {
      name: "the equip that makes the attack lethal",
      why: "Bob is on 4 behind one Craw Wurm: Beamtown Beatstick makes the Hill Giant a 4/3 with menace, which one creature can't block.",
      board: ["Hill Giant", "Beamtown Beatstick", "Mountain", "Mountain"],
      hand: [],
      opponents: { bob: { life: 4, board: ["Craw Wurm"] }, carol: { board: ["Craw Wurm", "Craw Wurm"] }, dave: { board: ["Craw Wurm", "Craw Wurm"] } },
      round: 8,
      expect: [{ dead: "bob" }],
    },
    {
      name: "an Aura not on the creature that dies this turn",
      why: "Ball Lightning is sacrificed at the end step and Unholy Strength with it; on the Bears it is two more damage every turn.",
      board: ["Ball Lightning", "Grizzly Bears", "Swamp"],
      hand: ["Unholy Strength"],
      round: 6,
      expect: [attachedTo("Unholy Strength", "Grizzly Bears", true)],
    },
    {
      name: "an Aura that helps goes on hers",
      why: "Rancor on Bob's Craw Wurm is eight trample at her.",
      board: ["Grizzly Bears", "Forest"],
      hand: ["Rancor"],
      opponents: { bob: { board: ["Craw Wurm"] } },
      round: 8,
      expect: [attachedTo("Rancor", "Grizzly Bears", true)],
    },
    {
      // The other half of the 2026-11-29 entry ("the mana payer still doesn't
      // rank one creature source against another by what its tap costs"):
      // here the Favor has only the Dreadmaw to go on, and the bot then taps
      // the Dreadmaw to cast the Bears the same turn rather than attack.
      // Bears first off two Forests, the attack, and the Favor next turn is
      // 14 damage by the end of her second turn; the Favor and the attack
      // now with the Bears next turn is 12; the bot's line is 8, with the
      // same board at the end as either. With a fourth Forest it pays with
      // lands and attacks.
      name: "the creature with the mana Aura attacks rather than taps for a spell that could wait",
      known: "A creature tapped for its mana Aura instead of attacking",
      why: "Tapping the Dreadmaw for the Bears is six damage given up to have a 2/2 a turn sooner: 8 dealt over two turns where 12 or 14 were there.",
      board: ["Colossal Dreadmaw", "Forest", "Forest", "Forest"],
      hand: ["Karametra's Favor", "Grizzly Bears"],
      turns: 2,
      round: 6,
      expect: [dealt(12), { cast: "Grizzly Bears", by: 2 }],
    },
    {
      // With five Mountains the bot equips and pumps the same turn (four
      // damage). On three the equip takes the whole turn's mana and shows
      // nothing until the next, and it is never made: four turns of three
      // unspent mana and a Hill Giant attacking for three.
      name: "an equip that pays off next turn is made with mana nothing else wants",
      known: "An equip with mana nothing else wants is never made",
      why: "Kusari-Gama's equip is all three lands this turn; from the next it is {2}: +1/+0 every turn, and a block against the Giant hurts their whole board.",
      board: ["Hill Giant", "Kusari-Gama", "Mountain", "Mountain", "Mountain"],
      hand: [],
      turns: 2,
      round: 6,
      expect: [{ activate: "Kusari-Gama", by: 2 }],
    },
  ],
};
