---
name: prompt-review
description: Mass-review the questions the game puts to players (a target, a card to discard, a mode, a pile, a number, a sacrifice, "pay X life?") as the real game screen shows them — replay kept live games (or play fresh bot games), draw every distinct decision on the dev build's prompt gallery, and read the banner, popups, buttons and lit cards beside each card's Oracle text to find prompts a player would misread, find unclear, or that contradict the card. Use when the user asks to review, audit or check the game's prompts, decision wording, banner text, or whether what the game asks makes sense from a player's point of view.
---

# Review the game's prompts

A prompt is whatever the screen shows a player when the game asks them
something: the bottom-right decision banner, a popup (a search, a scry, the
mulligan), its buttons, and the cards and players lit to be clicked. Most of
the words are the client's (`App.tsx` composes them per decision kind); some
come from the engine (an offer's `prompt`, written in `game.ts` or a card's
definition). This review reads them the way a player would, many at once.

The deliverable is a list of findings, worst first, each with the screen it
was seen on, the words quoted, what's wrong for a player, and better words;
then fixes for the clear ones.

## 1. Collect and draw the decisions

Build first if the engine, protocol or server changed since the last build
(`npm run build -w engine && npm run build -w protocol && npm run build -w server`).
Then, in the background (a few minutes for a few hundred screens):

```bash
npm run prompts -- --days 3 --out .scratch/prompts/<name>
```

- `--days N`: the newest N day folders of `games/`, the live site's kept
  games (`npm run games:pull` fetches newer ones — only if the user wants
  today's). These are the questions real people were asked. Files or day
  folders can be named instead.
- `--decks "A,B,C,D" --seeds 1-4 [--max-turns 30]`: fresh games, every seat
  v1 (`engine/scripts/tool-decks.mjs` names), for cards the live games never
  showed. Both sources can go in one run.
- `--per N` (2): how many of each decision shape are kept. `--kinds a,b`
  writes only those kinds. `--skip-render --out <dir>` rewrites the digest
  alone.

It writes `<out>/index.md` (counts by kind, the parts) and `digest-NN.md`
parts of 60 screens. Each entry: the card asking and its Oracle text, the
stack, the banner's words and buttons, each popup's words, buttons and cards,
what's lit to click, page errors, and what the engine offered (ids as card
names). Identical screens are folded together, the count kept.

The three steps are `engine/scripts/prompt-harvest.mjs` (decisions →
`snapshots.jsonl`), `client/e2e/prompt-render.mjs` (each drawn on
`/prompt-gallery` in headless Chromium → `rendered.jsonl`) and
`scripts/prompts.mjs` (the digest). A screenshot of any one screen:

```bash
node client/e2e/prompt-render.mjs --in .scratch/prompts/<name>/snapshots.jsonl --out .scratch/prompts/<name>/one.jsonl --shots .scratch/prompts/<name>/shots --only <screen id>
```

## 2. Read them

One or two parts: read them here. More: an agent for two or three parts, in
parallel (general-purpose, `model: "sonnet"`), all pointed at one brief file
(the 2026-11-30 run's is `.scratch/prompts/try2/REVIEWER-BRIEF.md`, if it's
still there): read-only, the checklist below, cite screens by their "screen id"
(one reader cited entry numbers), and a list of what's **already found** —
`docs/client-gaps.md`'s "What the prompt reviews found, still open", what
`COMPLETED.md` says was fixed since, and anything newer — to be listed by
screen id but not re-reported. Then check every
finding yourself before it goes in the report: open its screenshot, read the
saved view and offer (`snapshots.jsonl`, by `id`), and find where the words
come from (below). An agent reading text alone misjudges what a screen makes
obvious.

What readers got wrong before (2026-11-30), worth checking first:
- "A *may* sacrifice or discard has no way to decline": the Yes/No usually
  came as the decision before it.
- "The prompt names the wrong card": usually an ability granted by another
  card (a Background, The Tabernacle, riot), whose source is the creature.
  Read the board for the granting card before calling it a bug.
- A count that doesn't match its cards: a card name with a comma in it.

A second run over more games: `--seen <earlier run's folder>` draws only the
decision shapes that run didn't.

**What to look for**, worst first:

1. **Wrong**: the prompt says something the card doesn't do, or offers what
   the card doesn't allow (asks for an artifact and lights creatures; "may"
   in the Oracle text with no way to decline, or a decline button where the
   card says "must"; the wrong player's name; the wrong zone).
2. **Missing what a player needs to answer**: which card is asking (a bare
   "Choose a card"), what the choice is for or where the cards go, how many
   (exactly, up to, at least), a cost's amount when it's known ("Pay X life
   (X = …)" where the screen could say "Pay 2 life").
3. **Engine words**: ids (`obj-12`), kind names (`choose-from-zone`,
   `permanent-or-player`), raw fragments ("choose player", "(1/2)" with
   nothing to say what it counts), JSON, `undefined`, `null`, `NaN`.
4. **Wording**: Magic's own terms where the card uses them ("target player",
   "sacrifice", "exile"), singular and plural, capitals, doubled words,
   punctuation; the same question worded the same way across cards (compare
   entries of one kind).
5. **The screen disagreeing with itself**: the banner and a popup saying
   different things, a button that contradicts the text, a popup's count
   that doesn't match its cards.
6. **Page errors** on any screen.

The words are read as laid out on screen, spacing and a heading's capitals
included, so they can be quoted as they stand. A `hung` entry is a screen
that never settled: draw it alone (`--only`) before calling it a bug, since
the page may have been worn out by the screens before it.

Not findings: art (blocked on purpose), the board layout, a bot's choice, the
engine's rules (unless the prompt shows a rules bug — then it's a bug report,
`bug-report` skill).

**Each finding**: screen id(s), kind, card, the words quoted, what a player
would get wrong, suggested words, and where the words come from.

## 3. Find where the words come from

- The client: `git grep -n "<a fixed piece of the words>" -- client/src`
  (most banners are composed in `App.tsx`: `zoneChoiceTitle`, the
  `choose-targets` banner, `NumberChoice`, `TriggerOrder`, `ZoneViewer`'s
  captions).
- The engine: an offer's `prompt` string. `git grep -a -n "<words>" -- engine/src`
  (`-a`: `game.ts` reads as binary), or the card's own file in
  `engine/src/cards/pool/`.

## 4. Fix or record

Fix the clear ones under the standing authorization: client words with a
unit test where the text comes from a pure function, engine words with the
test file of their decision; re-run the pipeline over the same `--out` to see
the screen change (`--only` the ids). Anything that needs a design call (a
new field on an offer, a decision drawn differently) goes in
`docs/client-gaps.md` with a `BACKLOG.md` line. Player-visible wording
changes get update notes (`client/public/updates.json`).

## Limits

- Only decisions the engine raises: the client's own steps before a cast is
  sent (choosing a spell's targets, X, modes, how to pay) aren't saved, since
  no room ever pushed them.
- A kept game replays only as far as this build follows it: one recorded on
  an older build may stop early (the harvest says how many).
- The gallery draws each decision fresh: anything the screen keeps from one
  frame to the next (an animation, a choice part made) isn't there.
