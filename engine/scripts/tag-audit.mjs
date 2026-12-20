// The bots' card readers checked against Scryfall Tagger's oracle tags: for
// each kind of card a bot rule asks about (a board wipe, a counterspell, a
// removal spell, a mana rock, a token or draw engine), the pool's cards the
// community tags as that kind which the bots' own reader doesn't recognise.
// Each miss is a card some bot rule treats as something else: Wrath of God
// unread as a sweep would be cast before combat over our own attackers
// (`holdsWipeForCombat`), a counterspell unread as one isn't kept as an
// answer (`answers`). A lead to read, not a verdict: the tags are a
// community's, and some are wrong for this (Settle the Wreckage is tagged
// `tutor` and `ramp`).
//
//   npm run bot:tags -w engine                       # every check, the 12 best-ranked misses each
//   npm run bot:tags -w engine -- --check sweeper    # one check
//   npm run bot:tags -w engine -- --all              # every miss, not 12
//   npm run bot:tags -w engine -- --extras           # also the cards read as the kind that carry no such tag
//   npm run bot:tags -w engine -- --json out.json    # every check's misses and extras, as data
//
// The tags are the card replacer's index (`server/data/oracle-tags/index.json`,
// rebuilt by `npm run gen:oracle-tags -w server`, most of an hour), so a card
// newer than it has none and is left out. Plays nothing; reads `dist/`: build first.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as E from "../dist/index.js";

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const valueOf = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args[at + 1];
};
const HERE = dirname(fileURLToPath(import.meta.url));
const INDEX = join(HERE, "..", "..", "server", "data", "oracle-tags", "index.json");

const index = JSON.parse(readFileSync(INDEX, "utf8"));
const registry = E.createDefaultRegistry();
/** Each card's tags as slugs, for the cards the pool has. */
const tagged = new Map();
for (const [name, ids] of Object.entries(index.cards)) {
  if (registry.has(name)) tagged.set(name, new Set(ids.map((i) => index.tags[i])));
}

const spell = (def) => def.types.includes("instant") || def.types.includes("sorcery");
const permanent = (def) => !spell(def);
const any = (tags, list) => list.some((tag) => tags.has(tag));
const OPPONENTS = 3;

/**
 * One check: the cards whose tags say the kind (`tags`, any of them; and every
 * one of `also`; none of `not`), among those `scope` takes, against `reads`,
 * the bots' reader for the kind. `rule` names what the bots do with it.
 * `detail` lists tags worth showing beside a miss (removal's kind).
 */
const CHECKS = [
  {
    key: "sweeper",
    what: "board wipes (instants and sorceries)",
    rule: "`sweepsOf`: holdsWipeForCombat, holdsLandWipe, ownWipeOnStack, v1's sweepWorth",
    tags: ["sweeper"],
    not: ["sweeper-graveyard"],
    scope: spell,
    // As the wipe rules read a cast (`offerEffect`): the spell's own effect,
    // not a mode's (a modal cast is read as nothing) or an overload's.
    // The text a cast can resolve with, as `wipeEffectsOf` reads it: the
    // overloaded text (Cyclonic Rift) and a modal cast's modes (Austere Command).
    reads: (def) =>
      [def.effect, def.overload?.effect, ...(def.castModal?.modes ?? []).map((m) => m.effect)].some(
        (effect) => E.sweepsOf(effect).length > 0,
      ),
    detail: ["sweeper-one-sided", "removal-destroy", "removal-exile", "removal-bounce", "removal-burn", "removal-toughness", "removal-sacrifice", "removal-tuck"],
  },
  {
    key: "counterspell",
    what: "counterspells (spells, and creatures that counter as they enter)",
    rule: "`isAnswer`: the `answers` reserve, holding mana up",
    tags: ["counterspell"],
    scope: (def) => spell(def) || def.types.includes("creature"),
    reads: (def) => E.isAnswer(def),
    detail: ["counterspell-soft", "counterspell-creature", "counterspell-noncreature", "counterspell-free"],
  },
  {
    key: "creature-removal",
    what: "spot removal for a creature (instants and sorceries)",
    rule: "`isRemoval`: earlyRemoval, the removal floors, interaction kept in hand",
    tags: ["removal-creature"],
    also: ["spot-removal"],
    scope: spell,
    reads: (def) => E.isRemoval(def),
    detail: ["removal-destroy", "removal-exile", "removal-burn", "removal-bounce", "removal-fight", "removal-bite", "removal-sacrifice", "removal-toughness", "removal-tuck", "edict"],
  },
  {
    key: "permanent-removal",
    what: "spot removal for an artifact, enchantment or any permanent (instants and sorceries)",
    rule: "`answersAPermanent`: an answer kept for an Equipment or an Aura",
    tags: ["removal-artifact", "removal-enchantment", "removal-permanent", "removal-nonland", "disenchant-naturalize"],
    also: ["spot-removal"],
    scope: spell,
    reads: (def) => E.answersAPermanent(def),
    detail: ["removal-destroy", "removal-exile", "removal-bounce", "removal-tuck", "removal-sacrifice", "disenchant-naturalize"],
  },
  {
    key: "mana",
    what: "mana rocks and dorks",
    rule: "`manaPerTurn`: nonlandMana, earlyMana, a rock's targetValue",
    tags: ["mana-rock", "mana-dork"],
    scope: permanent,
    reads: (def) => E.manaPerTurn(def) > 0,
    detail: ["ritual", "adds-multiple-mana", "mana-filter"],
  },
  {
    key: "token-engine",
    what: "permanents that keep making creature tokens",
    rule: "`tokenRate`: tokenEngines, engineScore",
    tags: ["repeatable-creature-tokens"],
    scope: permanent,
    reads: (def) => E.tokenRate(registry, def, OPPONENTS) > 0,
    detail: [],
  },
  {
    key: "draw-engine",
    what: "permanents that keep drawing cards",
    rule: "`drawRate`: drawEngines, engineScore",
    tags: ["repeatable-draw", "draw-engine"],
    scope: permanent,
    reads: (def) => E.drawRate(def, OPPONENTS) > 0,
    detail: ["repeatable-pure-draw", "repeatable-impulsive-draw", "life-for-cards"],
  },
];

const only = valueOf("check");
const checks = only === undefined ? CHECKS : CHECKS.filter((c) => c.key === only);
if (checks.length === 0) {
  console.error(`no check "${only}"; the checks: ${CHECKS.map((c) => c.key).join(", ")}`);
  process.exit(1);
}
const shown = has("all") ? Infinity : 12;
const rankOf = (name) => E.edhrecRankOf(name) ?? Infinity;
const byRank = (a, b) => rankOf(a) - rankOf(b) || (a < b ? -1 : 1);
const rankText = (name) => (Number.isFinite(rankOf(name)) ? `#${rankOf(name)}` : "unranked");

const report = {};
for (const check of checks) {
  const isKind = (tags) => any(tags, check.tags) && (check.also ?? []).every((t) => tags.has(t)) && !any(tags, check.not ?? []);
  const kind = [];
  const misses = [];
  const extras = [];
  for (const [name, tags] of tagged) {
    const def = registry.get(name);
    if (!check.scope(def)) continue;
    let read;
    try {
      read = check.reads(def);
    } catch (error) {
      read = `threw: ${error.message}`;
    }
    if (isKind(tags)) {
      kind.push(name);
      if (read !== true) misses.push(name);
    } else if (read === true) {
      extras.push(name);
    }
  }
  misses.sort(byRank);
  extras.sort(byRank);
  const readCount = kind.length - misses.length;
  const share = kind.length === 0 ? 0 : Math.round((100 * readCount) / kind.length);
  console.log(`\n${check.key} — ${check.what}`);
  console.log(`  bots' reader: ${check.rule}`);
  console.log(`  ${kind.length} tagged in the pool, ${readCount} read as such (${share}%), ${misses.length} missed; ${extras.length} read as such with no tag`);
  const line = (name) => {
    const tags = tagged.get(name);
    const notes = check.detail.filter((t) => tags.has(t));
    return `    ${rankText(name).padEnd(9)} ${name}${notes.length > 0 ? `  [${notes.join(", ")}]` : ""}`;
  };
  if (misses.length > 0) console.log(`  missed, best-ranked first:`);
  for (const name of misses.slice(0, shown)) console.log(line(name));
  if (misses.length > shown) console.log(`    … ${misses.length - shown} more (--all)`);
  if (has("extras") && extras.length > 0) {
    console.log(`  read as such, no tag:`);
    for (const name of extras.slice(0, shown)) console.log(line(name));
    if (extras.length > shown) console.log(`    … ${extras.length - shown} more (--all)`);
  }
  report[check.key] = { what: check.what, rule: check.rule, tagged: kind.length, read: readCount, misses, extras };
}

const out = valueOf("json");
if (out !== undefined) {
  writeFileSync(out, JSON.stringify({ tagsFrom: index.generatedAt, checks: report }, null, 2));
  console.log(`\nwritten to ${out}`);
}
console.log(`\ntags from ${index.generatedAt}; ${tagged.size} of the pool's cards carry some`);
