// "Sacrifice any number of creatures" as a spell's cost, where X is how many:
// Plumb the Forbidden, offered at its largest alone until 2026-12-30, was
// Koma and five Coils for a card each in the quick bot's hands and never cast
// by v2 (`bot:strength`, `docs/plans/card-strength.md`).

const creatures = (run, who = run.me) => run.state.zones.shared.battlefield.filter((id) => run.state.objects[id]?.controller === who && run.E.computeCharacteristics(run.state, run.registry, id).types.includes("creature"));

export default {
  concept: "Any number of creatures given up for a spell is as many as it is worth, not all there are",
  from: "docs/plans/card-strength.md, 2026-12-29 (Plumb the Forbidden)",
  boards: [
    {
      name: "Plumb the Forbidden keeps the creatures worth having",
      why: "Koma and Sheoldred for a card each is the game given away.",
      board: ["Swamp", "Swamp", "Koma, Cosmos Serpent", "Sheoldred, the Apocalypse"],
      hand: ["Plumb the Forbidden"],
      round: 8,
      turns: 2,
      expect: [{ controls: "Koma, Cosmos Serpent" }, { controls: "Sheoldred, the Apocalypse" }],
    },
    {
      name: "Plumb the Forbidden for a pile of Saprolings",
      why: "Four 1/1 tokens and two mana are five cards; one card is all it draws without them.",
      board: ["Swamp", "Swamp", { name: "Saproling Token", token: true }, { name: "Saproling Token", token: true }, { name: "Saproling Token", token: true }, { name: "Saproling Token", token: true }],
      opponents: { bob: { board: ["Craw Wurm", "Craw Wurm"] } },
      hand: ["Plumb the Forbidden"],
      round: 8,
      turns: 2,
      expect: [{ cast: "Plumb the Forbidden", by: 2 }, (run) => ({ passed: creatures(run).length === 0, detail: `the Saprolings went for it (${creatures(run).length} left)` })],
    },
    {
      name: "Plumb the Forbidden in answer to a wipe",
      why: "With Wrath of God on the stack every creature is lost: each is a card first.",
      board: ["Swamp", "Swamp", "Serra Angel", "Craw Wurm", "Hill Giant", "Grizzly Bears"],
      opponents: { bob: { board: ["Plains", "Plains", "Plains", "Plains"], hand: ["Wrath of God"] } },
      hand: ["Plumb the Forbidden"],
      round: 9,
      turns: 1,
      expect: [(run) => { const cast = run.moves.find((m) => /Plumb the Forbidden/.test(m.text)); return { passed: cast !== undefined && /X=4/.test(cast.text), detail: `Plumb for all four under the Wrath (${cast?.text ?? "not cast"})` }; }],
    },
  ],
};
