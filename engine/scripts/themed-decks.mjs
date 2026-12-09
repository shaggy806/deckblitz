// Random Commander decks with a plan, for watching the bots on cards and
// boards the kept decks never put in front of them (the user, 2026-12-09).
//
// The fuzzer's decks (`fuzz-decks.mjs`) are piles: 61 spells off a walk of
// the pool, 28 basics. They find engine faults under random play, and a bot
// can't be judged on one — nothing in it works with anything else, so no
// play is a misplay. The kept decks (starters, upgrades, strong decks, the
// tooling precons) are real and few: the bots have been watched on the same
// ~150 lists for months. A deck from here sits between: a random commander,
// the themes its text names, a real deck's skeleton (lands, ramp, card draw,
// removal, wipes) and the rest cards that share those themes, drawn at
// random with only a mild lean to played cards — so two seeds on the same
// commander still differ, and the pool's long tail gets played.
//
// A bot tool seats one by name through `findDeck` (`tool-decks.mjs`):
//
//   random:7                 seed 7's deck (its commander is the seed's too)
//   random:7:Lathril         seed 7's deck for the commander matching "Lathril"
//
// and `deck-winrates.mjs --pool random` deals tables from seeds 1-24
// (`RANDOM_DECKS=N` for another count). `npm run decks:random -w engine`
// prints them, and measures how cohesive they are (`themed-decks-cli.mjs`).
// Same seed, same deck, while the pool is the same: a new card changes what
// a seed deals, so keep a deck worth keeping as a file (`--write`).
//
// Everything is read off the card definitions' own text (`def.text`), by
// pattern: there is no table of cards here to keep up as the pool grows. The
// patterns are rough on purpose — a tag is a lean in a weighted draw, not a
// rules reading, and a wrong one costs a deck one odd card.
//
// Tool-only, like the tooling precons: nothing under `src/` reads it, so no
// room deals one and no player sees one.

import {
  POOL_CARDS,
  canCommandAlone,
  colorIdentityOf,
  createDefaultRegistry,
  createRng,
  edhrecRankOf,
  isDeckableCard,
  withinIdentity,
} from "../dist/index.js";

const COLORS = ["W", "U", "B", "R", "G"];
const BASIC_OF = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };

/** The 99's skeleton. What's left after these is the theme's. */
const LANDS = 37;
const ROLE_SLOTS = { ramp: 9, draw: 8, removal: 8, wipe: 2 };
/** Nonbasic lands by how many colours the deck has. */
const NONBASICS = [6, 5, 12, 17, 20, 22];
/** At most this many themes a deck: past three it is a pile again. */
const MAX_THEMES = 3;
/** What a deck's first, second and third theme count for in a card's fit. */
const THEME_SHARE = [1, 0.6, 0.4];
/** A theme needs this many cards in the commander's colours to be built on. */
const MIN_THEME_CARDS = 30;
/** Creatures a deck wants at least, unless its plan is spells. */
const MIN_CREATURES = 24;

// ---------------------------------------------------------------- the pool

const registry = createDefaultRegistry();

/** `{2}{W/U}{X}` → 3: generic as its number, X as 0, any other symbol 1. */
function manaValueOf(cost) {
  if (typeof cost !== "string") return 0;
  let total = 0;
  for (const [, sym] of cost.matchAll(/\{([^}]+)\}/g)) {
    if (/^\d+$/.test(sym)) total += Number(sym);
    else if (sym !== "X" && sym !== "Y") total += 1;
  }
  return total;
}

/** Coloured pips in a cost, by colour: what the basics are split by. */
function pipsOf(cost) {
  const pips = {};
  if (typeof cost !== "string") return pips;
  for (const [, sym] of cost.matchAll(/\{([^}]+)\}/g)) {
    for (const c of COLORS) if (sym.includes(c)) pips[c] = (pips[c] ?? 0) + 1;
  }
  return pips;
}

/** Cards that need something a deck from here doesn't bring (an Attraction
 * deck, sticker sheets, a Background's commander), so they'd sit dead. */
const DEAD = /\battractions?\b|\bstickers?\b|\bante\b/i;

const cards = POOL_CARDS.filter(isDeckableCard)
  .filter((d) => !DEAD.test(d.text ?? "") && !d.subtypes.includes("Background") && !d.subtypes.includes("Attraction"))
  .map((d) => {
    const text = d.text ?? "";
    return {
      def: d,
      name: d.name,
      text,
      // Reminder text says what a keyword does, not what the card is about.
      lower: text.replace(/\([^)]*\)/g, "").toLowerCase(),
      identity: colorIdentityOf(d, registry),
      mv: manaValueOf(d.manaCost),
      land: d.types.includes("land"),
      basic: d.supertypes.includes("basic"),
      creature: d.types.includes("creature"),
      rank: edhrecRankOf(d.name),
    };
  });
const byName = new Map(cards.map((c) => [c.name, c]));

// ------------------------------------------------------------------- roles

const ROLE_TEST = {
  // Mana ahead of the land drop: a rock, a dork, a land fetched.
  ramp: (c) =>
    !c.land &&
    c.mv <= 4 &&
    (/\{t\}[^.\n]*: add \{|add (one|two|three) mana|add \{[wubrgc]\}/.test(c.lower) ||
      /search your library for [^.]*\b(land|forest|plains|island|swamp|mountain)\b[^.]*onto the battlefield/.test(c.lower)),
  draw: (c) => !c.land && /draws? (a|two|three|four|x|that many) (additional )?cards?/.test(c.lower),
  removal: (c) =>
    !c.land &&
    (/(destroy|exile) (up to (one|two) )?(another )?target (nonland |noncreature |attacking |tapped )?(creature|permanent|artifact|enchantment|planeswalker)/.test(c.lower) ||
      /deals? (\d+|x) damage to (any target|target creature)/.test(c.lower) ||
      /counter target (\w+ )?spell/.test(c.lower) ||
      /target creature gets -\d+\/-\d+|return target (nonland |creature |)(permanent|creature) to its owner's hand/.test(c.lower)),
  wipe: (c) =>
    !c.land &&
    /(destroy|exile) (all|each) (other )?(nonland |non\w+ )?(creature|permanent)s?|all creatures get -\d|deals? (\d+|x) damage to each creature|each player sacrifices all/.test(
      c.lower,
    ),
};
const ROLES = Object.keys(ROLE_SLOTS);

// ------------------------------------------------------------------ themes

/** A card with an enters trigger of its own. */
const ENTERS = /\bwhen (this (creature|artifact|enchantment|permanent)|[^.,\n]{2,40}) enters\b/;
const EVASION = ["flying", "menace", "trample", "haste", "double strike", "unblockable"];

/**
 * What a deck can be about. `wants` says the card pays the theme off (it is
 * better for every other card of the theme); `gives` says it feeds the
 * theme. A theme with one pattern is a mechanic a card either names or
 * doesn't. `named`: a commander's deck is about it only when its text wants
 * it — every commander is legendary, and most have a keyword or an enters
 * trigger, which says nothing of the 99.
 */
const THEMES = [
  {
    key: "tokens",
    wants: /tokens? you control|whenever (you create|a token|one or more tokens|one or more creature tokens)|populate|for each (creature|token) you control|creatures you control get \+|convoke/,
    gives: (c) => /create[^.]*creature tokens?/.test(c.lower),
  },
  {
    key: "counters",
    wants: /with a \+1\/\+1 counter|for each \+1\/\+1 counter|proliferate|whenever (one or more )?\+1\/\+1 counters? (is|are) put|that many plus one|twice that many[^.]*counters|counters? on (it|them) instead/,
    gives: (c) => /\+1\/\+1 counter/.test(c.lower),
  },
  {
    key: "graveyard",
    wants: /from (your|a) graveyard|cards? in your graveyard|flashback|unearth|dredge|delve|threshold|delirium|escape/,
    gives: (c) => /\bmills?\b|surveil|into your graveyard|draws? [^.]*then discards?|discard [^.]*then draw/.test(c.lower),
  },
  {
    key: "sacrifice", named: true,
    wants: /whenever (a|another|one or more) [^.\n]*(creatures?|permanents?)[^.\n]* (dies|die|is put into a graveyard)|whenever you sacrifice|sacrifice (a|another) (creature|permanent|artifact|token)/,
    gives: (c) => (c.creature && /when [^.,\n]{2,40} dies/.test(c.lower)) || /create[^.]*creature tokens?/.test(c.lower),
  },
  {
    key: "artifacts", named: true,
    wants: /artifacts? you control|whenever (an|one or more|another) [^.\n]{0,20}artifacts?|artifact (card|spell)s?|affinity|metalcraft|improvise/,
    gives: (c) => c.def.types.includes("artifact"),
  },
  {
    key: "enchantments", named: true,
    wants: /enchantments? you control|whenever (an|one or more|another) [^.\n]{0,20}enchantments?|enchantment (card|spell)s?|constellation|enchantress/,
    gives: (c) => c.def.types.includes("enchantment"),
  },
  {
    key: "voltron",
    wants: /\bequipment\b|equipped creature|\bauras?\b|enchanted creature|\bmodified\b|commander damage/,
    gives: (c) => c.def.subtypes.includes("Equipment") || c.def.subtypes.includes("Aura"),
  },
  {
    key: "spells",
    wants: /instant or sorcery|instant and sorcery|instant and\/or sorcery|instant, sorcery|noncreature spell|magecraft|prowess|whenever you cast (an instant|a sorcery|your second spell)|\bstorm\b|copy target (instant|sorcery|spell)/,
    gives: (c) => (c.def.types.includes("instant") || c.def.types.includes("sorcery")) && c.mv <= 3,
  },
  {
    key: "lifegain", named: true,
    wants: /whenever you gain life|you('ve)? gained (\d+ or more )?life|your life total is|if you gained life/,
    gives: (c) => /you gain (\d+|x|that much) life|lifelink|gains? life equal/.test(c.lower) || c.def.keywords.includes("lifelink"),
  },
  {
    key: "lands",
    wants: /landfall|whenever a land (enters|you control)|whenever (one or more )?lands? (enters|enter)|lands? you control|land cards? from your graveyard/,
    gives: (c) => /additional lands?|search your library for [^.]*land[^.]*battlefield|put (a|up to \w+) land cards?/.test(c.lower),
  },
  {
    key: "card draw", named: true,
    wants: /whenever you draw|second card each turn|cards? in your hand|no maximum hand size/,
    gives: (c) => ROLE_TEST.draw(c),
  },
  {
    key: "discard",
    wants: /whenever (you|an opponent|a player|one or more players) discards?|madness|hellbent|each opponent discards|whenever you cycle|cycling/,
    gives: (c) => /discards? (a|two|your|x|that) /.test(c.lower),
  },
  {
    key: "attacking", named: true,
    wants: /whenever [^.\n]{0,40}attacks?\b|deals? combat damage to (a player|an opponent)|additional combat|attacking creatures?|\braid\b|battalion|exalted/,
    gives: (c) => c.creature && c.mv <= 4 && EVASION.some((k) => c.def.keywords.includes(k)),
  },
  {
    key: "blink", named: true,
    wants: /exile [^.\n]*,? then return (it|that card|them|those cards) to the battlefield|return (it|that card|them) to the battlefield under (its|their) owner's control|whenever (a|another|one or more) [^.\n]{0,30}creatures? (you control )?enters?\b/,
    gives: (c) => c.creature && ENTERS.test(c.lower),
  },
  {
    key: "legends", named: true,
    wants: /\blegendary\b|\bhistoric\b/,
    gives: (c) => c.def.supertypes.includes("legendary") && !c.land,
  },
  { key: "energy", wants: /\{e\}|energy counter/ },
  { key: "treasure", wants: /\btreasures?\b/ },
  { key: "food", wants: /\bfoods?\b/ },
  { key: "clues", wants: /\bclues?\b|investigate/ },
  { key: "poison", wants: /poison counter|\btoxic\b|\binfect\b/, gives: (c) => c.def.keywords.includes("infect") || Number(c.def.toxic) > 0 },
  { key: "mill", wants: /(target|each) (player|opponent) mills|opponent's graveyard|opponents' graveyards|cards? in (an|target) opponent's graveyard/ },
  { key: "vehicles", wants: /\bvehicles?\b|\bcrews?\b/, gives: (c) => c.def.subtypes.includes("Vehicle") },
  { key: "dice", wants: /rolls? (a|one|two|x|one or more) (d\d+|dice|die|six-sided)|roll a d20/ },
  { key: "coins", wants: /flips? a coin|coin flips?/ },
  { key: "goad", wants: /\bgoad(s|ed)?\b/ },
  { key: "monarch", wants: /\bmonarch\b|the initiative|venture into/ },
  { key: "sagas", wants: /\bsagas?\b|lore counter/, gives: (c) => c.def.subtypes.includes("Saga") },
  { key: "planeswalkers", wants: /planeswalkers?\b|loyalty/, gives: (c) => c.def.types.includes("planeswalker") },
  { key: "-1/-1 counters", wants: /-1\/-1 counter|\bwither\b/ },
  { key: "cast from exile", wants: /exile the top [^.]*\. [^.]*you may (play|cast)|from exile|\bforetell\b|\bplot\b|\bsuspend\b/ },
  { key: "flying", named: true, wants: /creatures? (you control )?with flying/, gives: (c) => c.creature && c.def.keywords.includes("flying") },
  { key: "big creatures", named: true, wants: /power 4 or greater|power 5 or greater|greatest power|\bferocious\b|\bformidable\b/, gives: (c) => c.creature && Number(c.def.power) >= 5 },
  { key: "toughness", named: true, wants: /\bdefender\b|toughness rather than|greatest toughness|toughness \d or greater/, gives: (c) => c.def.keywords.includes("defender") },
  { key: "copies", wants: /copy of|becomes? a copy|\bclone\b/ },
  { key: "theft", wants: /gain control of|you control but don't own|owned by (an opponent|another player)/ },
  { key: "burn", wants: /deals? (\d+|x|that much) damage to (each opponent|any target|target player|target opponent|each player)|whenever [^.\n]*deals noncombat damage/ },
  { key: "untapping", wants: /untap (target|all|each|another|up to)|becomes? tapped|whenever [^.\n]*becomes untapped|\binspired\b/ },
  { key: "extra mana", named: true, wants: /\{x\}|mana of any (one )?color|for each [^.\n]*add|double the amount of mana/, gives: (c) => ROLE_TEST.ramp(c) },
  { key: "voting", wants: /\bvotes?\b|council's dilemma|will of the council|\btempt(s|ing)? (you|each)/ },
  { key: "snow", wants: /\bsnow\b|\{s\}/, gives: (c) => c.def.supertypes.includes("snow") },
  { key: "exile matters", wants: /cards? (you own )?in exile|exiled with|\bprocess\b|\bvoid\b/ },
  { key: "experience", wants: /experience counter/ },
  { key: "cascade", wants: /\bcascade\b|\bdiscover\b|without paying its mana cost/ },
  { key: "mutate", wants: /\bmutates?\b/ },
  { key: "party", wants: /\bparty\b|cleric, rogue, warrior/ },
  { key: "day and night", wants: /it becomes (day|night)|daybound|nightbound|\btransforms?\b/ },
];

for (const c of cards) {
  c.roles = new Set(ROLES.filter((r) => ROLE_TEST[r](c)));
  c.wants = new Set();
  c.gives = new Set();
  for (const t of THEMES) {
    if (t.wants.test(c.lower)) c.wants.add(t.key);
    else if (t.gives?.(c)) c.gives.add(t.key);
  }
}

// ------------------------------------------------------------------ tribes

/** `Elf` → `Elves`. Oracle text names a type with its capital, so the match
 * is case-sensitive and a "Wall" isn't every "wall". */
const IRREGULAR = { Elf: "Elves", Dwarf: "Dwarves", Wolf: "Wolves", Werewolf: "Werewolves", Mouse: "Mice", Fungus: "Fungi", Ox: "Oxen", Pegasus: "Pegasi", Cyclops: "Cyclopes", Djinn: "Djinn", Merfolk: "Merfolk", Kor: "Kor", Fish: "Fish", Sheep: "Sheep", Elk: "Elk", Thrull: "Thrulls", Nautilus: "Nautiluses", Octopus: "Octopuses" };
const pluralOf = (t) =>
  IRREGULAR[t] ?? (/[^aeiou]y$/.test(t) ? `${t.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(t) ? `${t}es` : `${t}s`);

const tribeSize = new Map();
for (const c of cards) if (c.creature) for (const t of c.def.subtypes) tribeSize.set(t, (tribeSize.get(t) ?? 0) + 1);
/** Types too small to fill a deck's theme slots are no tribe. */
const TRIBES = [...tribeSize].filter(([, n]) => n >= 12).map(([t]) => t);
const tribeRe = new Map(TRIBES.map((t) => [t, new RegExp(`\\b(${t}|${pluralOf(t)})\\b`)]));
/** A commander's text with what its tokens are taken out: "create a 1/1
 * Soldier" doesn't make it a Soldier deck. */
const sansTokens = (text) => text.replace(/\([^)]*\)/g, "").replace(/[Cc]reates? [^.\n]*tokens?[^.\n]*/g, "");

/** How much `c` belongs to tribe `t`: a member 1, a card that names it 1.4. */
function tribeScore(c, t) {
  if (tribeRe.get(t).test(c.text.replace(/\([^)]*\)/g, ""))) return 1.4;
  if (c.creature && (c.def.subtypes.includes(t) || c.def.keywords.includes("changeling"))) return 1;
  return 0;
}

// ------------------------------------------------------------- the drawing

/** How likely a card is by how much it's played. `spice` 0 leans hard on
 * EDHREC rank (a deck of staples), 1 ignores it (the whole pool alike). A card with no rank (a new set's)
 * counts as an obscure one. */
function popularity(c, spice) {
  const rank = c.rank ?? 15000;
  return (1 / (1 + rank / 1000)) ** (2 * (1 - spice));
}
const CURVE = [1, 1.1, 1.3, 1.25, 1, 0.7, 0.45, 0.3];
const curve = (c) => CURVE[Math.min(c.mv, CURVE.length - 1)];

/** `count` of `pool` without replacement, each by its `weight` (the
 * exponential-key trick: the largest `u^(1/w)` win). */
function draw(pool, count, weight, rng) {
  return pool
    .map((c) => {
      const w = weight(c);
      return { c, key: w > 0 ? rng.next() ** (1 / w) : -1 };
    })
    .filter((x) => x.key >= 0)
    .sort((a, b) => b.key - a.key)
    .slice(0, count)
    .map((x) => x.c);
}

/** `RANDOM_DECK_SPICE=0.2` moves every deck a tool seats by a `random:` name
 * (a worker inherits it), so a whole bench can play nearer the staples or
 * further into the tail. A different spice is a different deck for a seed. */
const DEFAULT_SPICE = Number(process.env.RANDOM_DECK_SPICE ?? 0.5);

const commanders = cards.filter((c) => canCommandAlone(c.def) && c.def.chooseColorAsCommander !== true);

/** The commander a spec names: exactly, else by substring. */
function commanderNamed(wanted) {
  const w = wanted.trim().toLowerCase();
  const found = commanders.find((c) => c.name.toLowerCase() === w) ?? commanders.find((c) => c.name.toLowerCase().includes(w));
  if (found === undefined) throw new Error(`no commander matching "${wanted}" (one that can command alone)`);
  return found;
}

/**
 * The themes a commander's deck is built on, most telling first: the tribes
 * its text names, then the themes it names, the narrowest first (a commander
 * that says "energy" and "attacks" is an energy deck). One that names nothing
 * buildable gets its own creature type if that's a tribe, then themes at
 * random — a deck about something beats a deck about nothing.
 */
function themesFor(commander, inIdentity, rng) {
  const size = (score) => inIdentity.reduce((n, c) => n + (score(c) > 0 ? 1 : 0), 0);
  const themes = [];
  const add = (theme) => {
    if (themes.length < MAX_THEMES && !themes.some((t) => t.key === theme.key) && size(theme.score) >= MIN_THEME_CARDS) themes.push(theme);
  };
  const tribe = (t) => ({ key: `${t} tribe`, score: (c) => tribeScore(c, t) });
  const themed = (t) => ({ key: t.key, score: (c) => (c.wants.has(t.key) ? 1.3 : c.gives.has(t.key) ? 0.8 : 0) });

  const named = sansTokens(commander.text);
  for (const t of TRIBES) if (tribeRe.get(t).test(named)) add(tribe(t));
  const own = THEMES.filter((t) => commander.wants.has(t.key) || (commander.gives.has(t.key) && t.named !== true))
    .map((t) => ({ t, n: size(themed(t).score), wants: commander.wants.has(t.key) }))
    // What it pays off before what it merely is; then the narrower theme.
    .sort((a, b) => Number(b.wants) - Number(a.wants) || a.n - b.n);
  for (const { t } of own) add(themed(t));

  if (themes.length === 0) {
    const types = commander.def.subtypes.filter((t) => tribeRe.has(t)).sort((a, b) => tribeSize.get(a) - tribeSize.get(b));
    for (const t of types.slice(0, 1)) add(tribe(t));
  }
  if (themes.length === 0) {
    const order = draw(THEMES, THEMES.length, () => 1, rng);
    for (const t of order) if (themes.length < 2) add(themed(t));
  }
  return themes;
}

/**
 * A deck: `{ name, commanders, cards, description, themes, roles, score }`.
 * `seed` settles everything; `commander` (a name or part of one) fixes the
 * commander and leaves the rest to the seed. `spice` (0-1, default 0.5) is
 * how far from the played cards the draw strays.
 */
export function themedDeck(seed, options = {}) {
  const spice = options.spice ?? DEFAULT_SPICE;
  const rng = createRng(seed * 104729 + 17);
  const commander =
    options.commander !== undefined && options.commander !== null
      ? commanderNamed(options.commander)
      : draw(commanders, 1, (c) => popularity(c, Math.max(spice, 0.5)), rng)[0];
  const identity = commander.identity;
  const inIdentity = cards.filter((c) => c.name !== commander.name && !c.basic && withinIdentity(c.identity, identity));
  const themes = themesFor(commander, inIdentity, rng);
  /** A card's fit: its best theme, the deck's first counting most, and a
   * little for every other it shares. */
  const fit = (c) => {
    const scores = themes.map((t, i) => t.score(c) * THEME_SHARE[i]).sort((a, b) => b - a);
    return scores.length === 0 ? 0 : scores[0] + scores.slice(1).reduce((s, x) => s + x, 0) * 0.5;
  };
  const spellsPlan = themes.some((t) => t.key === "spells");

  const chosen = new Map();
  const roleOf = new Map();
  const take = (picked, role) => {
    for (const c of picked) {
      chosen.set(c.name, c);
      roleOf.set(c.name, role);
    }
  };
  const free = (c) => !chosen.has(c.name);
  const spells = inIdentity.filter((c) => !c.land);

  // The skeleton: each role's cards, the ones that fit the theme likelier.
  for (const role of ROLES) {
    take(draw(spells.filter((c) => free(c) && c.roles.has(role)), ROLE_SLOTS[role], (c) => popularity(c, spice) * curve(c) * (1 + 2 * fit(c)), rng), role);
  }

  // The theme's cards: creatures first, up to the count a deck wants, then
  // whatever fits. A theme too thin for its slots leaves the rest to good
  // creatures in the colours.
  const nonland = 99 - LANDS;
  const themeWeight = (c) => popularity(c, spice) * curve(c) * fit(c) ** 1.5;
  const creaturesNow = () => [...chosen.values()].filter((c) => c.creature).length;
  if (!spellsPlan) {
    const want = Math.min(nonland - chosen.size, Math.max(0, MIN_CREATURES - creaturesNow()));
    take(draw(spells.filter((c) => free(c) && c.creature), want, themeWeight, rng), "theme");
  }
  take(draw(spells.filter(free), nonland - chosen.size, themeWeight, rng), "theme");
  take(draw(spells.filter((c) => free(c) && (c.creature || spellsPlan)), nonland - chosen.size, (c) => popularity(c, spice * 0.5) * curve(c), rng), "filler");

  // Lands. Nonbasics: in a deck of several colours the ones that make more
  // than one of them, a few that make none; then basics by the spells' pips.
  const colors = COLORS.filter((c) => identity.has(c));
  const anyColor = /mana of any (one )?(color|type)|any color in your commander/;
  const landWeight = (c) => {
    const makes = COLORS.filter((x) => c.identity.has(x)).length;
    const fixing = colors.length < 2 ? 1 : makes >= 2 ? 6 : anyColor.test(c.lower) ? 3 : makes === 1 ? 1.5 : 1;
    return popularity(c, spice * 0.6) * fixing * (1 + fit(c));
  };
  const nonbasics = draw(inIdentity.filter((c) => c.land), NONBASICS[colors.length], landWeight, rng);
  take(nonbasics, "land");
  const pips = {};
  for (const c of [commander, ...chosen.values()]) for (const [k, n] of Object.entries(pipsOf(c.def.manaCost))) pips[k] = (pips[k] ?? 0) + n;
  const basicCount = 99 - chosen.size;
  const totalPips = colors.reduce((n, c) => n + (pips[c] ?? 0), 0);
  // Largest remainder, so the counts add up to exactly the basics left.
  const shares = colors.map((c) => ({ c, exact: totalPips === 0 ? basicCount / colors.length : (basicCount * (pips[c] ?? 0)) / totalPips }));
  const counts = new Map(shares.map((s) => [s.c, Math.floor(s.exact)]));
  const left = basicCount - [...counts.values()].reduce((a, b) => a + b, 0);
  for (const s of [...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, left)) counts.set(s.c, counts.get(s.c) + 1);
  const basics = colors.length === 0 ? Array(basicCount).fill("Wastes") : colors.flatMap((c) => Array(counts.get(c)).fill(BASIC_OF[c]));

  const list = [...chosen.values()];
  const short = commander.name.split(",")[0].split(" // ")[0];
  const nonlands = list.filter((c) => !c.land);
  return {
    name: `${short} r${seed}`,
    commanders: [commander.name],
    cards: [...list.map((c) => c.name), ...basics],
    description: `A random ${themes.map((t) => t.key).join(" / ") || "good-stuff"} deck (seed ${seed})`,
    seed,
    themes: themes.map((t) => t.key),
    roles: Object.fromEntries(list.map((c) => [c.name, roleOf.get(c.name)])),
    /** Of the nonland cards, how many share a theme with the deck. */
    cohesion: nonlands.filter((c) => fit(c) > 0).length / nonlands.length,
    /** The same over every nonland card the commander allows: what a deck
     * drawn blind from its colours would come to. */
    blind: spells.filter((c) => fit(c) > 0).length / spells.length,
  };
}

/**
 * How many of a kept deck's nonland cards share a theme with its commander,
 * by the same reading — the yardstick a random deck's `cohesion` is held to
 * (a precon, a strong deck). `null` for a deck with no single commander here.
 */
export function cohesionOf(deck) {
  const commander = byName.get(deck.commanders?.[0] ?? "");
  if (commander === undefined) return null;
  const inIdentity = cards.filter((c) => c.name !== commander.name && !c.basic && withinIdentity(c.identity, commander.identity));
  const themes = themesFor(commander, inIdentity, createRng(1));
  const nonlands = [...new Set(deck.cards)].map((n) => byName.get(n)).filter((c) => c !== undefined && !c.land);
  if (nonlands.length === 0) return null;
  const hit = nonlands.filter((c) => themes.some((t) => t.score(c) > 0));
  const fits = (c) => themes.some((t) => t.score(c) > 0);
  const spells = inIdentity.filter((c) => !c.land);
  return {
    themes: themes.map((t) => t.key),
    cohesion: hit.length / nonlands.length,
    blind: spells.filter(fits).length / spells.length,
  };
}

/** The numbers a deck is judged by at a glance. */
export function deckShape(deck) {
  const list = deck.cards.map((n) => byName.get(n)).filter((c) => c !== undefined);
  const nonlands = list.filter((c) => !c.land);
  const count = (role) => nonlands.filter((c) => c.roles.has(role)).length;
  return {
    lands: list.filter((c) => c.land).length,
    creatures: nonlands.filter((c) => c.creature).length,
    ramp: count("ramp"),
    draw: count("draw"),
    removal: count("removal"),
    wipes: count("wipe"),
    avgMv: nonlands.reduce((n, c) => n + c.mv, 0) / Math.max(1, nonlands.length),
    medianRank: (() => {
      const ranks = nonlands.map((c) => c.rank ?? 30000).sort((a, b) => a - b);
      return ranks[Math.floor(ranks.length / 2)] ?? null;
    })(),
  };
}

/**
 * The deck a `random:…` name asks for (`findDeck`): `random:7`, or
 * `random:7:Lathril` for seed 7's deck under that commander. `null` when the
 * name isn't one.
 */
export function randomDeckNamed(name) {
  const m = /^random:(\d+)(?::(.+))?$/i.exec(name.trim());
  if (m === null) return null;
  return themedDeck(Number(m[1]), { commander: m[2] ?? null });
}

/** `count` decks, seeds `first` on: what `--pool random` deals from. */
export function themedDecks(count, first = 1) {
  return Array.from({ length: count }, (_, i) => themedDeck(first + i));
}
