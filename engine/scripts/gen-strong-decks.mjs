// Generates `src/strong-decks.ts`: the Bracket 4 pool's average decks, one a
// commander, each EDHREC's average of the Bracket 4 ("optimized") decks it
// lists for that commander (`docs/plans/strong-bot-decks.md`). No one
// player's list: the pool held eight real decks copied from Archidekt until
// 2026-11-25, when the user took them out for want of their builders'
// permission.
//
//   npm run build -w engine && npm run decks:strong -w engine
//   npm run decks:strong -w engine -- --fetch     (a new snapshot first)
//
// Without `--fetch` nothing touches the network: the lists are read from the
// snapshot, `data/edhrec-average-decks.json`. `--fetch` rewrites the snapshot
// from json.edhrec.com first — not a documented API (`top-commanders.mjs`
// says the same of its pages), so one request a second, one a commander.
//
// A list ships only whole: a card the pool lacks stops the run, as does a
// list that isn't one commander and 99 cards. Bench a refreshed list before
// committing it (`bot:losses --budget live`, a deck against three Bracket 3
// decks): an average is only as good as the bots play it, and Atraxa's won 4
// of 24 where the others won 6 to 13 (2026-11-25), so it isn't here.
//
// `--pool casual` (`npm run decks:casual -w engine`, 2026-12-18) does the same
// for the Bracket 1 pool: `src/casual-decks.ts` from
// `data/edhrec-bracket1-decks.json`, EDHREC's "exhibition" averages.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createDefaultRegistry } from "../dist/index.js";

/** The two pools of average decks. Each deck is its short name (the name a
 * seat and a log show is "<short> <suffix>") and its commander's EDHREC slug.
 * `bracket` is EDHREC's name for the bracket in its addresses, which kept
 * the names of before the 2026-12-14 bracket update (checked 2026-12-18). */
const POOLS = {
  strong: {
    number: "4",
    bracket: "optimized",
    suffix: "(Average)",
    snapshot: "data/edhrec-average-decks.json",
    out: "src/strong-decks.ts",
    decks: [
      ["Krenko", "krenko-mob-boss"],
      ["Edgar Markov", "edgar-markov"],
      ["The Ur-Dragon", "the-ur-dragon"],
      ["Y'shtola", "yshtola-nights-blessed"],
      ["Lathril", "lathril-blade-of-the-elves"],
      ["Giada", "giada-font-of-hope"],
      ["Pantlaza", "pantlaza-sun-favored"],
      ["Grand Arbiter Augustin", "grand-arbiter-augustin-iv"],
      ["Etali", "etali-primal-conqueror"],
      ["Zur", "zur-the-enchanter"],
      ["Liesa", "liesa-shroud-of-dusk"],
    ],
  },
  // Bracket 1 (2026-12-18): the commanders with the most decks their
  // builders call Bracket 1 on EDHREC, among the top 260 commanders. A
  // Bracket 1 deck is built round a theme, so its average is one too: Gods
  // for Esika, Hare Apparent for Arabella. Benched among the precons before
  // joining (`deck-winrates.mjs --pool casual`, 8 games a deck): the 24 tried
  // held 61% of the seats and won 47% of the games. Left out: Child of Alara
  // and Sisay, whose averages hold a Game Changer (Farewell; Teferi, Time
  // Raveler), which Bracket 1 allows none of; and Avatar Aang, Flubs,
  // Tovolar, Zedruu and Urtet, which won none of their 8.
  casual: {
    number: "1",
    bracket: "exhibition",
    suffix: "(Bracket 1 Average)",
    snapshot: "data/edhrec-bracket1-decks.json",
    out: "src/casual-decks.ts",
    decks: [
      ["Esika", "esika-god-of-the-tree"],
      ["Jodah", "jodah-the-unifier"],
      ["Marina Vendrell", "marina-vendrell"],
      ["Kynaios and Tiro", "kynaios-and-tiro-of-meletis"],
      ["Aragorn", "aragorn-the-uniter"],
      ["Cosmic Spider-Man", "cosmic-spider-man"],
      ["Infinite Guideline Station", "infinite-guideline-station"],
      ["Omnath", "omnath-locus-of-all"],
      ["Mr. House", "mr-house-president-and-ceo"],
      ["Fynn", "fynn-the-fangbearer"],
      ["Tom Bombadil", "tom-bombadil"],
      ["Terra", "terra-magical-adept"],
      ["Kibo", "kibo-uktabi-prince"],
      ["Arabella", "arabella-abandoned-doll"],
      ["Kotis", "kotis-the-fangkeeper"],
      ["Rin and Seri", "rin-and-seri-inseparable"],
      ["Ms. Bumbleflower", "ms-bumbleflower"],
    ],
  },
};
const poolArg = process.argv.indexOf("--pool");
const poolName = poolArg >= 0 ? process.argv[poolArg + 1] : "strong";
const POOL = POOLS[poolName];
if (POOL === undefined) throw new Error(`--pool ${poolName}: strong or casual`);
const { number: NUMBER, bracket: BRACKET, decks: DECKS } = POOL;
const EDHREC_INTERVAL_MS = 1000;

const root = new URL("../", import.meta.url);
const snapshotUrl = new URL(POOL.snapshot, root);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchSnapshot() {
  const decks = [];
  for (const [short, slug] of DECKS) {
    const url = `https://json.edhrec.com/pages/average-decks/${slug}/${BRACKET}.json`;
    const res = await fetch(url, { headers: { "User-Agent": "deck-list-tool/1.0", Accept: "application/json" } });
    if (!res.ok) throw new Error(`${url} -> ${res.status} ${res.statusText}`);
    const page = await res.json();
    if (page.deck.commander.length !== 1) throw new Error(`${short}: ${page.deck.commander.length} commanders`);
    decks.push({
      slug,
      name: `${short} ${POOL.suffix}`,
      commander: page.deck.commander[0],
      // How many decks of the bracket EDHREC averaged.
      counted: page.bracket_counts[NUMBER],
      cards: Object.values(page.deck.cards).flat(),
    });
    await delay(EDHREC_INTERVAL_MS);
  }
  const snapshot = {
    source: `https://json.edhrec.com/pages/average-decks/<slug>/${BRACKET}.json`,
    taken: new Date().toISOString().slice(0, 10),
    decks,
  };
  // One card a line, so a refreshed list reads as a diff.
  const text = JSON.stringify(snapshot, null, 1).replace(/\[\n\s+("(?:[^"\\]|\\.)*"),\n\s+(\d+)\n\s+\]/g, "[$1, $2]");
  writeFileSync(snapshotUrl, `${text}\n`);
}

if (process.argv.includes("--fetch")) await fetchSnapshot();
if (!existsSync(snapshotUrl)) throw new Error("no snapshot: run with --fetch");
const snapshot = JSON.parse(readFileSync(snapshotUrl, "utf8"));
const registry = createDefaultRegistry();

for (const deck of snapshot.decks) {
  const size = deck.cards.reduce((n, [, count]) => n + count, 0);
  if (size !== 99) throw new Error(`${deck.name}: ${size} cards beside its commander`);
  const missing = [deck.commander, ...deck.cards.map(([name]) => name)].filter((name) => !registry.has(name));
  if (missing.length > 0) throw new Error(`${deck.name}: not in the pool: ${missing.join(", ")}`);
}

const body = snapshot.decks
  .map((d) => {
    const average = {
      source: "EDHREC",
      url: `https://edhrec.com/average-decks/${d.slug}/${BRACKET}`,
      decks: d.counted,
      taken: snapshot.taken,
    };
    const description = `EDHREC's average of the ${d.counted.toLocaleString("en-US")} Bracket ${NUMBER} decks it lists for ${d.commander}: no one player's list.`;
    return `  {
    name: ${JSON.stringify(d.name)},
    commander: ${JSON.stringify(d.commander)},
    description: ${JSON.stringify(description)},
    average: ${JSON.stringify(average)},
    printed: [
${d.cards.map(([name, count]) => `      [${JSON.stringify(name)}, ${count}],`).join("\n")}
    ],
  },`;
  })
  .join("\n");

const HEADER = `// GENERATED by scripts/gen-strong-decks.mjs from ${POOL.snapshot} — don't edit.
// See docs/plans/strong-bot-decks.md.

`;
const TYPES = `/** For a deck one player built (\`houseStrongDecks\`): who, and where. Only
 * ever a deck its builder gave their word for. */
export interface DeckCredit {
  /** The creator's username where the deck is shared. */
  readonly author: string;
  /** The creator's own title for the deck. */
  readonly title: string;
  /** The deck's page; absent for a deck shared on no deck site. */
  readonly url?: string;
  /** What differs from the creator's list, for a deck not played exactly as
   * listed: only ever with its creator's word. */
  readonly changed?: string;
  /** When the list was copied: their page shows their latest version. */
  readonly taken: string;
}

/** For an average deck: whose average, of how many decks, and its page. */
export interface DeckAverage {
  readonly source: "EDHREC";
  readonly url: string;
  /** How many decks of its bracket were averaged. */
  readonly decks: number;
  /** When the list was taken: the page shows the average as it is now. */
  readonly taken: string;
}

export interface StrongDeckData {
  readonly name: string;
  readonly commander: string;
  readonly description: string;
  readonly average: DeckAverage;
  readonly printed: readonly (readonly [string, number])[];
}

`;
const data = (name) => `export const ${name}: readonly StrongDeckData[] = [
${body}
];
`;
writeFileSync(
  new URL(POOL.out, root),
  poolName === "strong"
    ? HEADER + TYPES + data("STRONG_DECK_DATA")
    : `${HEADER}import type { StrongDeckData } from "./strong-decks.js";

/** The Bracket 1 pool's average decks (\`CASUAL_DECKS\`). */
${data("CASUAL_DECK_DATA")}`,
);
console.log(`${POOL.out}: ${snapshot.decks.length} average decks, taken ${snapshot.taken}`);
