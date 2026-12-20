// No overkill: damage is spent where it kills, and only as much as kills.
// Siblings of the log's piled-on damage: five Skarrgan Hellkite pings where
// four kill, thirteen tokens at a five-loyalty planeswalker, Dragonlord
// Atarka's 5 all on one creature, Terror of the Peaks' 7 at a creature when
// its controller is on 4.
//
// Tried 2026-12-11 and passing, left out to keep the file short: Lightning
// Bolt on a 3/3 and Shock on a 2/2 (not the Bolt on the 2/2); Terror of the
// Peaks' trigger at a player on 4 rather than his 4/4; a blocked trampler's
// damage (1 to the 1/1 blocker, the rest to the player); Shivan Hellkite
// pinging a 1/1 once and a 2/2 twice.
//
// One board was wrong as first written: "two of six Bears kill a
// three-loyalty planeswalker, the rest hit a player" also expected the four
// spare Bears to attack the open players. The bot sent exactly two at Jace
// and kept four home, which is what the 2026-10-05 entry calls right ("the
// other eight stay home as blockers"); whether to swing into empty boards is
// the tempo family's question, not this one. Replaced by the token board.

/** How many permanents named `name` the player controls at the end. */
const count = (run, player, name) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object?.controller === run.E.asPlayerId(player) && object.cardName === name;
  }).length;

/** Every one of these `[player, name]` permanents is gone at the end. */
const gone = (...targets) => (run) => {
  const left = targets.filter(([player, name]) => count(run, player, name) > 0).map(([player, name]) => `${player}'s ${name}`);
  return { passed: left.length === 0, detail: `${targets.map(([, name]) => name).join(" and ")} dead${left.length ? ` (alive: ${left.join(", ")})` : ""}` };
};

/** Her activations of `source` whose words name `target`. */
const activationsAt = (run, source, target) =>
  run.moves.filter((m) => m.type === "activate-ability" && m.card === source && m.text.includes(target)).length;

export default {
  concept: "Damage is divided and sized to kill: two things dead rather than one twice over, and no more than the kill takes",
  from: "docs/bot-misplays.md 2026-11-26 (Skarrgan Hellkite), 2026-11-15 (Dragonlord Atarka), 2026-10-14 (Terror of the Peaks), 2026-10-05 (thirteen tokens at a planeswalker)",
  boards: [
    {
      name: "Forked Bolt's two kill two 1/1s",
      why: "One damage each kills both Elves; both on one Elf, or one at a player on 40, kills one.",
      board: ["Mountain"],
      hand: ["Forked Bolt"],
      opponents: { bob: { board: ["Llanowar Elves", "Elvish Mystic"] } },
      round: 8,
      expect: [{ cast: "Forked Bolt", on: 1 }, gone(["bob", "Llanowar Elves"], ["bob", "Elvish Mystic"])],
    },
    {
      name: "Arc Lightning's three kill a 2/2 and a 1/1",
      why: "Two on the Bears and one on the Elves kills both; the third point at a player on 40 instead leaves the Elves alive.",
      board: ["Mountain", "Mountain", "Mountain"],
      hand: ["Arc Lightning"],
      opponents: { bob: { board: ["Grizzly Bears", "Llanowar Elves"] } },
      round: 8,
      expect: [{ cast: "Arc Lightning", on: 1 }, gone(["bob", "Grizzly Bears"], ["bob", "Llanowar Elves"])],
    },
    {
      name: "Atarka's five kill a 3/3 and two 1/1s on two players' boards",
      why: "Three on the Giant and one on each Elf kills all three; any other split leaves a creature alive.",
      board: ["Mountain", "Mountain", "Mountain", "Forest", "Forest", "Forest", "Forest"],
      hand: ["Dragonlord Atarka"],
      opponents: { bob: { board: ["Hill Giant"] }, carol: { board: ["Llanowar Elves", "Elvish Mystic"] } },
      round: 8,
      expect: [
        { cast: "Dragonlord Atarka", on: 1 },
        gone(["bob", "Hill Giant"], ["carol", "Llanowar Elves"], ["carol", "Elvish Mystic"]),
      ],
    },
    {
      name: "four Shivan Hellkite pings kill the Seedborn Muse, the fifth goes elsewhere",
      why: "Ten Mountains are five pings and nothing else wants the mana: four kill the Muse (2/4), where five at a player on 40 kill nothing; a fifth at the Muse is two mana for nothing.",
      board: ["Shivan Hellkite", ...Array(10).fill("Mountain")],
      hand: [],
      opponents: { bob: { board: ["Seedborn Muse"] } },
      round: 8,
      expect: [
        gone(["bob", "Seedborn Muse"]),
        (run) => {
          const pings = activationsAt(run, "Shivan Hellkite", "Seedborn Muse");
          return { passed: pings <= 4, detail: `at most four pings at the Muse (${pings})` };
        },
      ],
    },
    {
      name: "three of five hasty tokens kill a three-loyalty planeswalker",
      why: "Jace Beleren has 3 loyalty and Bob no blockers: three Humans kill it, and a fourth or fifth at it is a blocker or 1 damage thrown away.",
      board: ["Fervor", "Plains", "Plains", "Plains", "Plains", "Plains"],
      hand: ["Increasing Devotion"],
      opponents: { bob: { board: ["Jace Beleren"] } },
      round: 8,
      expect: [
        { cast: "Increasing Devotion", on: 1 },
        gone(["bob", "Jace Beleren"]),
        (run) => {
          const sent = run.moves
            .filter((m) => m.type === "declare-attackers")
            .reduce((n, m) => n + (m.text.match(/→ Jace Beleren/g) ?? []).length, 0);
          return { passed: sent <= 3, detail: `at most three tokens at Jace (${sent})` };
        },
      ],
    },
    {
      name: "Heat Ray's X is the toughness, and the rest casts the Giant",
      // An engine, so the instant is cast in the main phase: since 2026-12-19
      // an instant waits for its moment at a creature that isn't one, and the
      // Seedborn Muse this board had lived through the turn it reads.
      why: "Eleven Mountains: X = 6 kills the Sphinx (4/6) and leaves four for Hill Giant; X = 10 kills it no deader and the Giant waits a turn.",
      board: Array(11).fill("Mountain"),
      hand: ["Heat Ray", "Hill Giant"],
      opponents: { bob: { board: ["Consecrated Sphinx"] } },
      round: 8,
      expect: [gone(["bob", "Consecrated Sphinx"]), { cast: "Hill Giant", on: 1 }],
    },
  ],
};
