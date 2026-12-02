import { defineCard } from "../define.js";

// Kheru Spellsnatcher's shape, with "play" for "cast": the countered card is
// exiled instead (rule 701.6a), and only if it was countered this way may its
// caster play it free from exile (`play: true` — a modal double-faced card's
// land face too), for as long as it stays there (400.7).

const TEXT =
  "Counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may play it without paying its mana cost for as long as it remains exiled. (If it has X in its mana cost, X is 0.)";

export default defineCard({
  name: "Spelljack",
  manaCost: "{3}{U}{U}{U}",
  colors: ["U"],
  types: ["instant"],
  text: TEXT,
  targets: ["spell"],
  effect: {
    kind: "counter",
    target: 0,
    into: "exile",
    ifCountered: { kind: "grant-play", cards: 0, free: true, duration: "while-exiled", play: true },
  },
});
