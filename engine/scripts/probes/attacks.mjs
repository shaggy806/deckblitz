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
  ],
};
