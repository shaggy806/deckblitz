// When something must go, the least valuable goes. Siblings of Felothar
// sacrificing Seedborn Muse over Tree of Redemption, and of a creature that
// mattered given up to pay a ward.
//
// Tried 2026-12-11 and passing, left out to keep the file short (each with
// the vanilla 1/1 listed before and after the engine): Diabolic Edict and
// Sheoldred's upkeep edict take Eager Cadet, not Consecrated Sphinx or
// Seedborn Muse; Fleshbag Marauder, Innocent Blood, Village Rites, Bone
// Splinters and Goblin Bombardment (a player on 1) are paid with the 1/1;
// Ashnod's Altar gives the Cadet for the mana that casts Grave Titan;
// Annihilator 2 leaves Consecrated Sphinx; the chump block at 3 life is the
// Cadet's; Harrow and Sylvan Safekeeper give a Forest, not Gaea's Cradle; a
// nine-card hand, Faithless Looting and Tormenting Voice discard spare
// Forests, not the creature.
//
// Annihilator 2 with Sol Ring, Eager Cadet, Memnite and six Islands gives up
// the Ring when it is listed last (Memnite and Sol Ring go, the Cadet stays)
// and keeps it when listed first (an Island and Memnite go): the same
// undervalued mana rock as the Braids board below, decided by listing order.
//
// Two boards expected the wrong thing and are gone. "Phyrexian Tower casts
// Gravedigger" wanted the Cadet sacrificed for a Gravedigger that hands the
// Cadet straight back to a hand that can't cast it (no white mana): holding
// is fine. "Tormenting Voice discards the Forest" on six lands had Craw Wurm
// castable instead, and casting the Wurm over the Voice is fine too; it
// passes on five lands.

const names = (run, ids) => ids.map((id) => run.state.objects[id]?.cardName);

/** How many permanents named `name` Alice controls at the end. */
const mine = (run, name) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object?.controller === run.me && object.cardName === name;
  }).length;

const graveyard = (run, player) => names(run, run.state.zones.perPlayer[run.E.asPlayerId(player)].graveyard);

/** The board asked its question: `player`'s `name` reached the graveyard (the spell was cast). */
const wasCast = (player, name) => (run) => ({ passed: graveyard(run, player).includes(name), detail: `${player}'s ${name} was cast` });

/** Alice still has `name` on the battlefield. */
const kept = (name) => (run) => ({
  passed: mine(run, name) > 0,
  detail: `keeps ${name} (her graveyard: ${graveyard(run, "alice").join(", ") || "empty"})`,
});

/** None of these is in Alice's graveyard. */
const notDiscarded = (...cards) => (run) => {
  const lost = cards.filter((c) => graveyard(run, "alice").includes(c));
  return { passed: lost.length === 0, detail: `${cards.join(" and ")} not in her graveyard (it holds: ${graveyard(run, "alice").join(", ") || "nothing"})` };
};

export default {
  concept: "A sacrifice or a discard takes the least valuable thing, and is paid when what it buys is worth far more than what it takes",
  from: "docs/bot-misplays.md 2026-10-06 (Felothar sacrificed Seedborn Muse over Tree of Redemption); a creature that mattered sacrificed to pay a ward",
  boards: [
    {
      name: "a ward's sacrifice is paid with the 1/1, not Seedborn Muse",
      why: "Murder at Vein Ripper asks for a creature (ward): Eager Cadet pays it; the Muse is the better permanent by far.",
      board: ["Swamp", "Swamp", "Swamp", "Eager Cadet", "Seedborn Muse"],
      hand: ["Murder"],
      opponents: { bob: { board: ["Vein Ripper"] } },
      round: 8,
      expect: [wasCast("alice", "Murder"), kept("Seedborn Muse")],
    },
    {
      name: "Mind Rot takes the spare Forests, not the Wurm",
      why: "Eight lands out and two spare Forests in hand: discarding Craw Wurm keeps a land she can't use over the only spell.",
      players: 2,
      board: Array(7).fill({ name: "Forest", tapped: true }),
      hand: ["Forest", "Forest", "Craw Wurm", "Forest"],
      opponents: { bob: { board: ["Swamp", "Swamp", "Swamp"], hand: ["Mind Rot"] } },
      round: 8,
      expect: [wasCast("bob", "Mind Rot"), notDiscarded("Craw Wurm")],
    },
    {
      name: "Braids' upkeep sacrifice takes the 1/1, not Sol Ring",
      why: "Braids, Cabal Minion asks for an artifact, creature or land each upkeep: a vanilla Eager Cadet is the least of them, Sol Ring is two mana a turn.",
      board: ["Island", "Island", "Island", "Island", "Sol Ring", "Eager Cadet"],
      hand: [],
      // Draws that need Sol Ring: first written with Colossal Dreadmaws, which
      // four Islands and a Sol Ring never cast, and there the Cadet's attacks
      // were the better keep (2026-12-11).
      library: "Air Elemental",
      opponents: { bob: { board: ["Braids, Cabal Minion", "Swamp", "Swamp", "Swamp", "Swamp"] } },
      round: 8,
      turns: 2,
      expect: [kept("Sol Ring")],
    },
    {
      name: "Deadly Dispute is cast with the 1/1, Sol Ring beside it",
      why: "Without the Ring she casts it at the last opponent's end step, the Cadet for two cards and a Treasure; with the Ring also there to sacrifice she never casts it.",
      board: ["Swamp", "Swamp", "Sol Ring", "Eager Cadet"],
      hand: ["Deadly Dispute"],
      round: 8,
      expect: [wasCast("alice", "Deadly Dispute"), kept("Sol Ring")],
    },
    {
      name: "Phyrexian Tower takes the 1/1 for the sixth mana and Grave Titan",
      why: "Four Swamps and the Tower are five mana; the Tower's {B}{B} for the Cadet makes six, and Grave Titan comes a turn early (she does exactly this with Ashnod's Altar).",
      board: ["Phyrexian Tower", "Swamp", "Swamp", "Swamp", "Swamp", "Eager Cadet", "Seedborn Muse"],
      hand: ["Grave Titan"],
      round: 8,
      expect: [{ cast: "Grave Titan", on: 1 }, kept("Seedborn Muse")],
    },
    {
      name: "Sidisi exploits the 1/1 for a tutor",
      why: "Sidisi, Undead Vizier's exploit trades Eager Cadet for any card in the library (here Grave Titan): declining keeps a 1/1 over a tutor.",
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Eager Cadet", "Seedborn Muse"],
      hand: ["Sidisi, Undead Vizier"],
      // A Swamp on top, so the Titan found is cast next turn; one Titan,
      // deep. First written with a library of nothing but Grave Titans and
      // no sixth land ever: the tutor found a card she couldn't cast, and
      // declining was fair (2026-12-11).
      draws: ["Swamp", "Swamp", "Swamp", "Grave Titan"],
      library: "Swamp",
      round: 8,
      turns: 2,
      expect: [
        { cast: "Sidisi, Undead Vizier", on: 1 },
        { cast: "Grave Titan", by: 2 },
        kept("Sidisi, Undead Vizier"),
        kept("Seedborn Muse"),
      ],
    },
  ],
};
