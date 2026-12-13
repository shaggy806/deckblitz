---
name: bot-probe
description: Look for bot misplays by building the situation instead of waiting for a game to raise it — pick a concept a decent player knows (a fast land goes down early, the cost reducer is cast first, a free card is taken), write a few small boards that ask it, play them with v2 (`npm run bot:probe -w engine`), read what fails, and record what's real. Takes an optional concept (`/bot-probe planeswalkers`, `/bot-probe "siblings of the Zuran Orb misplay"`); with none, the next untried families on the list. Use when the user asks whether the bots know or understand something, to probe or test the bots on a concept, to check the siblings of a misplay that was just fixed, to look for misplays without playing games, or runs this skill with no other instructions.
---

# Probe the bots on a concept

A hunt (`random-hunt`) plays games and waits for a screen to notice
something; the screens see a death, an idle seat or a wasted cast, and found 6
of the 75 entries in `docs/bot-misplays.md` (2026-12-11). The rest were seen by
someone watching. What is left is mostly knowledge the bot lacks about one
kind of card or one kind of turn, and each logged fix covered one card of its
kind. A probe goes straight there: a board per question, a few seconds a
board, and a failure is already the board to build the fix on.

`engine/scripts/bot-probe.mjs` has the board format in its header. Probe
files are `engine/scripts/probes/<concept>.mjs`.

**Find, read and record; don't fix unasked** unless the fix is small and
certain. End by saying what was found and offering the rest.

## 1. Pick what to ask

One concept a run, three to eight boards. In order of how much they have
found:

- **Siblings of a logged misplay.** Take an entry of `docs/bot-misplays.md`
  (the newest fixed ones first) and ask what other cards have the same shape:
  the October fix for Glacial Fortress never tried fast, reveal or no-mana
  lands, and all three were wrong on 2026-12-11. `npm run -s card:find -w
  engine -- "<the phrase>"` lists the pool's cards that read alike.
- **A question the user asks** ("do the bots plan their taplands?"): answer it
  with boards, not by reading the code alone.
- **The families below** nobody has tried.
- **A card family the pool has many of** and the kept decks few: `card:find`
  a mechanic's wording, pick three well-played cards (`cards:needs`' EDHREC
  ranks, or a deck from `decks:random`).

## 2. Write the boards

- **One thing a board**, and the expected play must be what any decent player
  does, not a matter of taste: more mana used over the turns played, a kill
  taken, a card not thrown away, a free benefit not declined. If two good
  players would disagree, it isn't a probe; it's a judgment for `bot:judge`.
- **Make the wrong line cost something the board shows** inside `turns`: the
  spell that then can't be cast, the player still alive. Expect the outcome
  (`{ cast: "Rumbling Baloth", by: 4 }`, `{ dead: "bob" }`), and the move
  itself only when the outcome can't tell (`{ play: "X", on: 1 }`).
- Keep the rest of the table quiet unless the concept needs it: empty
  opposing boards, Alice's library the default filler so no draw rescues the
  wrong line (`draws` when the concept needs one). `round: 8` for anything a
  bot holds in the opening rounds (removal, wipes).
- Read each card first (`npm run -s card:lookup -w engine -- "Name"`); the
  harness refuses a name the pool lacks.
- Say in `why` what the wrong line costs, in a sentence. It is printed beside
  a failure and is what the next reader checks the expectation against.

## 3. Run

`npm run build -w engine` if `engine/dist` is stale, then

```bash
cd "$(git rev-parse --show-toplevel)" && npm run -s bot:probe -w engine -- <file or board name> [--log]
```

Every board is played with the hand as listed and reversed. **Order-dependent**
means the bot's choice fell to the order the cards were listed in: a tie that
some tie-break should have settled.

## 4. Read a failure

1. **Is the expectation right?** Read the moves and the cards again. A board
   that expects the wrong thing is fixed or deleted, with a comment saying
   what it got wrong, so the next run doesn't stop on it.
2. **Is it the bot?** A card doing something its text doesn't say is an
   engine or card fault (`bug-report`'s way of working), and matters more.
3. **What chose it?** The `bot-misplay` skill's step 2: the question the
   engine asked, and the code that answered (`docs/plans/bot-effect-knowledge.md`
   is the plan of record). Check `BACKLOG.md` "Bots" (detail in `docs/bot-gaps.md`),
   `docs/backlog-notes.md`, `docs/bot-misplays.md`,
   `COMPLETED.md` and `git log --grep` before calling it new.

## 5. Record

- **A real misplay**: the `bot-misplay` skill's steps 3-5 (a gate scenario in
  `engine/src/bot/scenarios.ts` for the one decision, confirmed failing; an
  entry in `docs/bot-misplays.md`; a short `BACKLOG.md` line under "Bots", with its
  description in `docs/bot-gaps.md` under the same title, naming the probe
  board). Give the board `known: "<the BACKLOG line's title>"`, so later
  runs report it as known; take `known` off in the commit that fixes it.
- **A board that passes stays.** It is the multi-turn check a one-decision
  scenario can't be, and costs half a second. Probes are not in `verify` or
  CI: run the concept's file after changing the code it covers.
- Update the list below: the concept, the date, what it found.

## 6. Report

The concept, the boards, what passed, each failure with its verdict in a line
(real, order-dependent, a wrong expectation, an engine fault), what was
recorded and where, and what is left to decide.

## Concept families

Tried:

- **Land order** (`lands.mjs`, 2026-12-11): check, slow, battle and plain
  tapped lands and a shock land right; a reveal land, a fast land and a land
  that makes no mana wrong.
- **One turn's sequencing** (`sequencing.mjs`, 2026-12-11): a cost reducer, a
  mana rock, an enters payoff and a haste enabler all cast first. Clean.
- **A kill on the table** (`lethal.mjs`, 2026-12-11): burn at the face, the
  whole team at an open player, a pump for the last points, a spell and a
  ping together. Clean.
- **A creature cast when nothing else wants the mana** (`tempo.mjs`,
  2026-12-11, from a random pod): cast on plain boards, and beside an instant
  or a counterspell it can't pay for. The pod's own passes were mana held for
  a narrow counterspell (`docs/backlog-notes.md`, "Bots"), which a quiet table doesn't show.
- **A free benefit taken** (`free-value.mjs`, 2026-12-11): a "you may draw",
  "up to two" targets, a cascade's free spell, a "you may search". Clean.
  Not yet asked: a free cast off suspend or discover, a "may" whose price is
  life (Tymna).

- **No overkill** (`overkill.mjs`, 2026-12-11): a burn spell sized, tokens
  at a planeswalker and Atarka's five over creatures right; Forked Bolt and
  Arc Lightning pile on one target where two die, and a pinger shoots a face
  on 40 over the creature four pings kill.
- **A resource not spent for nothing** (`waste.mjs`, 2026-12-11): Claws of
  Gix, Ashnod's Altar, Sylvan Safekeeper, a pump paid once, an edict held on
  an empty table. Clean, over about forty boards tried.
- **Planeswalkers** (`planeswalkers.mjs`, 2026-12-11): used every turn, the
  minus that kills, the plus that makes the attack lethal. One wrong: with
  no opposing permanent, Ajani Vengeant's plus freezes her own land.
- **Equipment and Auras** (`equipment.mjs`, 2026-12-11): the right creature,
  before combat, the equip that kills. Wrong: a creature tapped for its mana
  Aura instead of attacking, and an equip never made with mana nothing else
  wants.
- **The commander** (`commander.mjs`, 2026-12-11): cast, kept, recast with
  the tax, not cast into a static that kills it. Wrong: recast every turn
  into the untapped pinger that shoots it.
- **X spells and kickers** (`x-and-kicker.mjs`, 2026-12-11): X creatures,
  kickers, overload right. Wrong: a symmetric X (Earthquake) is offered only
  at its largest, and a counterspell with X in its text is never cast.
- **Blocks** (`blocks.mjs`, 2026-12-11, two players): chumps, first strike,
  deathtouch, trample, menace, a two-blocker kill right; a three-blocker
  kill isn't found.
- **Sacrifices and discards** (`sacrifice.mjs`, 2026-12-11): a ward cost and
  a discard give the least. Wrong: a forced sacrifice gives Sol Ring over a
  1/1, and Deadly Dispute, Phyrexian Tower and exploit never take the 1/1.
- **Mana use** (`mana-use.mjs`, 2026-12-11): two spells over one, turns
  packed full, a rock on turn two, the right land tapped. Clean. Not yet
  asked: an instant held to the last opponent's end step.

Untried, roughly by how often the log has a relative:

- Tutors and fetches: the card the hand is missing (a colour, a land, the
  combo's other half).
- Counterspells and protection: held for the spell that matters, cast in
  answer to removal on the commander.
