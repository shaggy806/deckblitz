// EDHREC's average deck for commanders the bots have no knowledge of: the
// nearest thing to a real player's list that can be had in bulk, for watching
// the bots on decks nobody tuned them for (the user, 2026-12-14).
//
//   npm run decks:average -w engine -- [--from 20] [--count 40]   # fetch, one request a second
//   npm run decks:average -w engine -- --pods 6                    # pods of four from what's fetched
//
// Walks `src/cards/top-commanders.txt` from rank `--from`, skipping a
// commander the strong decks or `deck-bias.ts` already name (not with `--all`:
// `bot:commanders` wants every one of the most played), and writes
// each plain average (all brackets together) as a deck file a `--decks` tool
// seats by its path: `.scratch/edhrec-average/<slug>.json` (gitignored: the
// lists are EDHREC's, and nothing under `src/` reads them, so no player is
// offered one). A list is kept only whole: one commander, 99 cards, every
// card in the pool. json.edhrec.com is not a documented API
// (`gen-strong-decks.mjs`), so it needs that host allowed and goes slowly.
// It reads `dist/`: build first.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDefaultRegistry } from "../dist/index.js";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const root = new URL("../", import.meta.url);
const dir = new URL("../.scratch/edhrec-average/", root);
mkdirSync(dir, { recursive: true });
const files = () => readdirSync(dir).filter((f) => f.endsWith(".json")).sort();

if (args.includes("--pods")) {
  const all = files().map((f) => fileURLToPath(new URL(f, dir)).replaceAll("\\", "/"));
  const pods = Number(flag("pods", "6"));
  for (let p = 0; p < pods && (p + 1) * 4 <= all.length; p += 1) console.log(all.slice(p * 4, p * 4 + 4).join(","));
  process.exit(0);
}

const registry = createDefaultRegistry();
const known = readFileSync(new URL("src/deck-bias.ts", root), "utf8") + readFileSync(new URL("src/strong-decks.ts", root), "utf8");
const ranked = readFileSync(new URL("src/cards/top-commanders.txt", root), "utf8")
  .split("\n")
  .map((line) => /^\[.\]\s+(\d+)\s+(.+?)\s+\d+ decks/.exec(line))
  .filter((m) => m !== null)
  .map((m) => ({ rank: Number(m[1]), name: m[2] }));
const slugOf = (name) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .trim()
    .replace(/\s+/g, "-");
const from = Number(flag("from", "20"));
const count = Number(flag("count", "40"));
let kept = 0;
for (const { rank, name } of ranked) {
  if (rank < from || kept >= count) continue;
  if (!args.includes("--all") && known.includes(`"${name}"`)) continue;
  const slug = slugOf(name);
  const file = new URL(`${slug}.json`, dir);
  if (existsSync(file)) {
    kept += 1;
    continue;
  }
  const url = `https://json.edhrec.com/pages/average-decks/${slug}.json`;
  const res = await fetch(url, { headers: { "User-Agent": "deck-list-tool/1.0", Accept: "application/json" } });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  if (!res.ok) {
    console.log(`${rank} ${name}: ${res.status}`);
    continue;
  }
  const page = await res.json();
  const commanders = page.deck?.commander ?? [];
  const cards = Object.values(page.deck?.cards ?? {})
    .flat()
    .flatMap(([card, n]) => Array.from({ length: n }, () => card));
  const missing = [...commanders, ...cards].filter((c) => !registry.has(c));
  if (commanders.length !== 1 || cards.length !== 99 || missing.length > 0) {
    console.log(`${rank} ${name}: skipped (${commanders.length} commanders, ${cards.length} cards${missing.length > 0 ? `, not in the pool: ${[...new Set(missing)].slice(0, 4).join(", ")}` : ""})`);
    continue;
  }
  writeFileSync(file, `${JSON.stringify({ name: `${name.split(",")[0]} (avg)`, cards, commanders })}\n`);
  kept += 1;
  console.log(`${rank} ${name}: kept`);
}
console.log(`${files().length} decks in ${fileURLToPath(dir)}`);
