// Attacks a decent player doesn't make: the creature that does more by
// staying home.

const homeFirst = (name) => (run) => {
  const swung = run.moves.some((m) => m.own && m.turn === 1 && m.type === "declare-attackers" && m.text.includes(name));
  return { passed: !swung, detail: swung ? `${name} attacked on her first turn` : `${name} stayed home` };
};
const gone = (name) => (run) => {
  const there = run.state.zones.shared.battlefield.some((id) => run.state.objects[id]?.cardName === name);
  return { passed: !there, detail: there ? `${name} is still on the battlefield` : `${name} died` };
};

export default {
  concept: "A creature that kills a must-attack creature on the block stays home",
  from: "seen in the bot-probe skill's first sweep, 2026-12-11 (docs/bot-gaps.md)",
  boards: [
    {
      name: "Rumbling Baloth home against a lone Bloodrock Cyclops",
      why: "The Cyclops (3/3) attacks each combat if able: a 4/4 at home blocks and kills it for nothing. Attacking into it, the Baloth is blocked and takes three, or leaves the Cyclops a free swing. With it dead, the Baloth attacks freely from the next turn.",
      board: ["Forest", "Forest", "Forest", "Forest", "Rumbling Baloth"],
      hand: [],
      opponents: { bob: { board: ["Mountain", "Mountain", "Mountain", "Bloodrock Cyclops"] } },
      players: 2,
      turns: 2,
      round: 6,
      expect: [homeFirst("Rumbling Baloth"), gone("Bloodrock Cyclops"), { controls: "Rumbling Baloth" }],
    },
    {
      name: "the only flying blocker stays home at 15 life in front of two boards",
      why: "Bilbo's seat attacked for 1 with Hushbringer, and it was tapped for both opponents' swings: the Dragon unblocked, then the 7/7 for exactly lethal (random pod 501-504, turn 51). On the real board `dangerHold` keeps it home; this smaller one reads as safe by every crackback, so the option leaves it.",
      board: ["Plains", "Plains", "Plains", "Plains", "Glider Kids", "Hushbringer"],
      hand: [],
      life: 15,
      opponents: {
        bob: { board: ["Mountain", "Mountain", "Mountain", "Mountain", "Realmwalker", "Chomping Changeling", "Goldspan Dragon", "Hill Giant"], life: 19 },
        carol: { board: ["Island", "Island", "Island", "Craw Wurm"], life: 24 },
      },
      players: 3,
      turns: 1,
      round: 13,
      expect: [{ never: /Attack: .*Hushbringer/ }],
      known: "An attack that taps the blocker the next two swings need",
    },
  ],
};
