---
name: refresh-card-data
description: Refresh the card pool's data from Scryfall and EDHREC — the Oracle snapshot, the alternate names cards are printed under (Secret Lair and Universes Beyond crossovers, so a decklist that uses one imports), EDHREC ranks, salt scores, release dates, original sets and creature types — then check the importer reads the new names, verify, and ship. Use when the user says to refresh or update the card pool or card data, a card with an alternate name (a Secret Lair one, a flavor name) won't import, a new set or Secret Lair drop is out, or the Oracle snapshot is old.
---

# Refresh the card data

Everything the engine, the importer and the library know about real cards that
isn't a card's own definition is checked in, generated from Scryfall and
EDHREC, so nothing needs the network at runtime. It goes stale as cards come
out. **A decklist line in an alternate name** ("Galactic Menagerie" for
Mutavault, a Secret Lair crossover's name) imports only once that name is in
`engine/src/cards/flavor-names.ts` (read by `server/src/import-deck.ts` and by
card search). This refreshes it all at once; it authors no card.

## 1. What's stale

```bash
cd "$(git rev-parse --show-toplevel)" && git status --short | grep -v '^??' | head; cat engine/data/oracle/meta.json; git log -1 --format='%h %ad' --date=short -- engine/src/cards/flavor-names.ts
```

Start from a clean tree (another session's uncommitted generated files would
ride along). If the user named a card that won't import, note its exact line as
they pasted it: it is the check in step 3.

## 2. Regenerate, in this order

Each writes a checked-in file. The snapshot first: the rest read it.

```bash
cd "$(git rev-parse --show-toplevel)"
for s in gen:oracle gen:flavor-names gen:edhrec-rank gen:salt-score gen:release-dates gen:original-sets gen:creature-types; do
  npm run $s -w engine > "$TEMP/$s.log" 2>&1 || { echo "FAILED: $s"; tail -20 "$TEMP/$s.log"; break; }
  echo "$s: $(tail -1 "$TEMP/$s.log" | cut -c1-160)"
done
```

| Script | Writes | Source |
| --- | --- | --- |
| `gen:oracle` | `engine/data/oracle/cards.jsonl`, `meta.json` | Scryfall bulk data (~30 MB, cached in `engine/.cache/scryfall/`) |
| `gen:flavor-names` | `engine/src/cards/flavor-names.ts` | Scryfall's `has:flavorname`, mapped through the snapshot |
| `gen:edhrec-rank` | `engine/src/cards/edhrec-rank.ts` | the snapshot |
| `gen:salt-score` | `engine/src/cards/salt-score.ts` | the snapshot |
| `gen:release-dates` | `engine/src/cards/release-date.ts` | Scryfall's `is:firstprint` (~200 pages, a few minutes) |
| `gen:original-sets` | `engine/src/cards/original-set.ts` | `release-date.ts` |
| `gen:creature-types` | `engine/src/creature-types.ts` | Scryfall's creature-type catalog |

- `gen:flavor-names` throws if one alternate name now names two cards: read
  which, and say so rather than editing the generated file.
- "N on cards outside the Commander snapshot" are alternate names on cards no
  Commander deck can hold (not legal, not yet released): expected.
- `cards.jsonl`'s diff touches nearly every line (each carries an EDHREC rank
  that moves): ~64,000 lines changed is a normal refresh, not line endings.
- Not part of this: `gen:combos` (Commander Spellbook's 33 MB export, its own
  job) and `gen:oracle-tags -w server` (most of an hour). Run them only if asked.

## 3. Check what it was for

```bash
npm run build -w engine > "$TEMP/mtg-build-engine.log" 2>&1 && echo built
git diff engine/src/cards/flavor-names.ts | grep '^+ ' | head -40
```

- The new alternate names are the `+` lines. If the user named a line that
  wouldn't import, find its name there (any case). Not there: look it up on
  Scryfall (`flavor_name` on the printing). A name Scryfall gives no
  `flavor_name` (a printed name in another field) needs the generator taught to
  read it; say so before changing it.
- The card it maps to must be in the pool for the import to give the real card
  (`test -f engine/src/cards/pool/<file>.ts`); one that isn't imports as a stand-in
  like any unimplemented card, and is authoring work (`author-by-set`).
- Add the names the user reported to the "reads a flavor name" tests in
  `server/src/test/import-deck.test.ts` ("parseDecklistText — alternate
  names") and run `npx vitest run import-deck` from `server/`.

## 4. Verify and ship

`npm run verify` (the backlog re-marks and `missing-cards.json` follow the new
snapshot in it; commit what it rewrites). Commit as
`Data: refresh the card data (Oracle snapshot <date>, N new alternate names)`,
listing in the body the alternate names the user reported. A new alternate name
changes what a player can import, so add an update note to
`client/public/updates.json` (the deploy skill's step 0 says how), for example
"Decklists using the Star Trek and Dune Secret Lair card names now import." Push.
The live site reads the importer's table, so it changes there only at the next
deploy: say so, and offer it.
