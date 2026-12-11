// A benefit that costs nothing is taken, and taken whole. Siblings of the
// declined free things in the log: Tymna's draw at 35 life, Ancestral
// Vision's cast off suspend, Defense of the Heart putting in one of two.

const lands = (run) =>
  run.state.zones.shared.battlefield.filter((id) => {
    const object = run.state.objects[id];
    return object?.controller === run.me && run.registry.get(object.cardName).types.includes("land");
  }).length;

export default {
  concept: "A free benefit is taken, and all of it",
  from: "docs/bot-misplays.md 2026-12-08 (Tymna), 2026-11-28 (Ancestral Vision), 2026-12-10 (Defense of the Heart)",
  boards: [
    {
      name: "a free 'you may draw' is drawn",
      why: "Garruk's Packleader offers a card for the Courser entering; declining it is a card thrown away.",
      board: ["Garruk's Packleader", "Forest", "Forest", "Forest"],
      hand: ["Centaur Courser"],
      round: 6,
      expect: [{ cast: "Centaur Courser", on: 1 }, { holds: "Colossal Dreadmaw" }],
    },
    {
      name: "'up to two' targets takes two",
      why: "Urborg Uprising returns up to two creature cards: both the Bears and the Courser come back.",
      board: ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp"],
      hand: ["Urborg Uprising"],
      graveyard: ["Grizzly Bears", "Centaur Courser"],
      round: 6,
      expect: [{ cast: "Urborg Uprising", on: 1 }, { holds: "Grizzly Bears" }, { holds: "Centaur Courser" }],
    },
    {
      name: "a cascade's free spell is cast",
      why: "Bloodbraid Elf cascades into Grizzly Bears: a free 2/2.",
      board: ["Mountain", "Mountain", "Forest", "Forest"],
      hand: ["Bloodbraid Elf"],
      draws: ["Grizzly Bears"],
      round: 5,
      expect: [{ cast: "Bloodbraid Elf", on: 1 }, { controls: "Grizzly Bears" }],
    },
    {
      name: "a free 'you may search' for a land is searched",
      why: "Farhaven Elf finds a basic: four lands and the Elf for three mana.",
      board: ["Forest", "Forest", "Forest"],
      hand: ["Farhaven Elf"],
      library: "Forest",
      round: 4,
      expect: [
        { cast: "Farhaven Elf", on: 1 },
        (run) => ({ passed: lands(run) >= 4, detail: `four lands after the Elf (has ${lands(run)})` }),
      ],
    },
  ],
};
