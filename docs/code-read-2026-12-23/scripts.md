# scripts: `engine/scripts` and the root `scripts`

Nothing was run on the engine. Where a finding says "counted", the number comes from reading data files and sources
(`games/`, `captures/`, `spellbook-combos.json`, `pool-index.jsonl`, `git log`). Paths without a folder are in
`engine/scripts/`.

## 1. The bot a tool seats isn't the bot a room seats — POSSIBLE BUG

A room hands every bot the whole Commander Spellbook table (`server/src/room.ts:624-627`). Without it a bot knows only
the 92 combos of the bots' own decks and the tooling precons (`combos.generated.ts`).

**Case.** Kept game `2026-11-28/FDZVK-1`: a person's Gonti deck with Grindstone and Painter's Servant. A room's bot in
that seat mills the table out. `games:turns` sets "today's bot" beside that person, and its bot doesn't know the two
cards go together. Counted: in 77 of the 338 kept games with a person in them, a person's deck holds a combo the 92
lack, and in 34 one that wins by itself. So do 63 and 35 of the 111 average decks: the positions `bot:regret` last kept
are from K'rrik (12 such combos) and Korvold (13).

**Where.** Missing, on decks where it matters:
- `scripts/games-turns.mjs:55, 126, 147, 185`; `bot-regret.mjs:67, 69, 157`; `bot-versus.mjs:54`;
  `second-opinion.mjs:86-87`; `bot-diff-worker.mjs:18` (`--decks`); `deck-winrates-worker.mjs:62` (`--pool random`,
  `--with FILE`); `bot-replay.mjs:66` (`--from` a live capture)
- live captures: `captures-cli.mjs:38`, `check-scenarios.mjs:61`, `fit-scenarios.mjs:184` (8 of the 46 resolved ones
  are such decks, counted)

Given: `watch-game.mjs:87`, `bot-losses.mjs:299`, `decision-flags.mjs:357`, `random-hunt.mjs:88`, `bot-outs.mjs:193`,
`bot-judge.mjs:438, 559, 740, 747, 756, 798`, `bot-kills.mjs:90`, `bot-field.mjs:83`, `bot-combos.mjs:146`,
`deck-lens.mjs:120`.

**Same and different.** All are `new EvalBotController(seat, registry, …)` with a clock, options and weights over the
defaults. The table was added tool by tool (12-16, 12-19, 12-20, 12-22). `bot:second` came out behind: the `bot:watch
--count` line it prints (`second-opinion.mjs:169`) plays the pod with the table, so it can be another game.

**Gain and risk.** One `seatBot(E, seat, registry, { budget, options })` beside `clockOf`, and the verdicts on people's
own decks are about the bot they meet. Seeds and saved turns on those decks will play differently from before, and the 8
captures may answer differently: `bot:scenarios` says which. `bot:speed --against` shows which other games moved.

**Size** S for the tools listed, M for every tool. Sure.

## 2. What a wipe or a removal spell is, read by hand — POSSIBLE BUG

**Case.** A seat dies to creatures with a castable Toxic Deluge in hand. `bot:losses` flags neither "wipe unplayed" nor
"answer held": Deluge is `modify-pt-all`, which its list doesn't have. An overloaded Damn or Cyclonic Rift reads as
one-target removal, since `def.overload` is never looked at. Counted over the pool's 7,474 spells, with both readings
copied into a small script: `sweepsOf` takes 98 that the old list misses (without counting overloads), and **the old list
takes 34 that `sweepsOf` misses** (Balance, Single Combat, Arcbond: `sacrifice-all-but`, and wipes inside effect kinds it
doesn't open).

**Where.**
- old list: `bot-losses.mjs:191-212`, `bot-outs.mjs:163-176`, and **the live bot**, `engine/src/bot/interaction.ts:28-85`
  (another reader's area)
- the reading fixed on 2026-12-20: `sweepsOf` and `wipeEffectsOf` in `engine/src/controller.ts` (`:11292` and `:5970` at
  HEAD `dea78bb3f`; the uncommitted change there moves both 33 lines down), used by
  `bot-judge.mjs:403-414` and `tag-audit.mjs:66-71`
- removal: `REMOVES` at `bot-judge.mjs:712`, `bot-engines.mjs:167` and `bot-removals.mjs:104`, three different lists,
  against `isRemoval` (`engine/src/bot/features.ts:1053-1118`)

**Same and different.** The three `MASS` sets are the same six kinds. `sweepsOf` also takes shrinking, counters and
edicts, and its callers the overload and the modes. In `interaction.ts` it touches play: Deluge and an overloaded Rift
come back as "not interaction" and are scored by standings, where Wrath of God is scored on the player it hits. The
removal lists all miss -N/-N (Dismember, Bleed Dry; 84 spells counted), so `bot:judge --kind removal` never judges when
one is fired, and `bot:removals` counts it in hand (`:97`) but not when it is cast.

**Gain and risk.** One `isWipe(def)` for the two screens and the judge, true for either reading: swapping the old list for
`sweepsOf` alone would lose the 34. Flag rates will rise, so old percentages stop comparing. `bot-wipe-shapes.test.ts`
and `bot-card-readers.test.ts` cover `sweepsOf`. The `interaction.ts` half changes play: gate, `bot:diff`,
`games:turns again`.

**Size** S for the scripts, M for the bot with its judging. Sure of the code; the effect on play isn't measured.

## 3. A reshuffled deal keeps the game's dice — POSSIBLE BUG

**Case.** Delina, Wild Mage attacks and rolls a d20. `bot:judge --kind attacks --deals 8` and `bot:regret` (24 deals to
confirm) roll the same number in every deal unless something shuffles first, so one roll is reported as 8 or 24 results
with a small error. The same for a coin flip or a random discard.

**Where.** `redeal.mjs:32-42`, called at `bot-judge.mjs:436`, `bot-regret.mjs:156` and `scripts/games-turns.mjs:146`.

**Same and different.** `redeal` promises "what `me` can't know, drawn afresh" and redraws hands and libraries, but
leaves `rngState`, which `Game.fromSnapshot` rebuilds the random stream from (`game.ts:3822`). The other copies move it:
`engine/src/bot/determinize.ts:297`, `eval-bot.ts:1654`, `harvest-pairs-worker.mjs:135`. (`determinize`,
`determinize.ts:80`, doesn't either; only `bot:audit --rollout` uses it.)

**Gain and risk.** One line: `s.rngState = Math.floor(roll() * 2 ** 32)`. Shuffles were random already, since the order
under them changes. Runs from before and after aren't the same deals. No test covers it.

**Size** S (minutes). Sure.

## 4. Saved positions lose a declined "up to one" — POSSIBLE BUG

**Case.** `npm run game:replay -- <file> --to N`, stopped with Life from the Loam on the stack and one land chosen. The
two blank slots are written as `null`. `bot:replay --from` that file reads `null.kind` as the spell resolves
(`game.ts:74562`) and throws.

**Where.**
- written with plain `JSON.stringify`: `scripts/game-replay.mjs:167`, `scripts/games-turns.mjs:140`,
  `decision-flags.mjs:127` (`--keep`, often mid-stack), `bot-timings.mjs:248` (`--snaps`), `bot-judge.mjs:699`,
  `bot-kills.mjs:177`, `bot-losses.mjs:575`
- read with plain `JSON.parse`: `bot-anatomy.mjs:61`; `scripts/games-turns.mjs:54, 138`, which read cases that `:189`
  writes with blanks marked, so a mark comes back as a chosen target; `:155`
- right: `bot-replay.mjs:91, 134`, `watch-game.mjs:183`, `lag-hunt.mjs:123`, `bot-regret.mjs:141, 152`, `captures.mjs:25`

**Same and different.** Commit `3a7818344` (2026-12-11) moved "the scripts' saved positions" to `jsonKeepingBlanks` /
`parseKeepingBlanks`; these were missed or came later. Also, `bot:judge --save` puts the state under `snapshot`, and
`bot:replay --from` looks for `state` (`bot-replay.mjs:92`), so it can't open those files at all.

**Gain and risk.** A `savePosition` / `loadPosition` pair, or the two calls swapped in place. Old files still load. 7 of
the 255 files in `.scratch/replays` hold a blank slot, all harmlessly in `lastOnStack`, so it bites only on positions
saved mid-stack. `state-wire.test.ts` covers the pair.

**Size** S. Sure.

## 5. Twenty-five hand-written pools, and one that never ends — POSSIBLE BUG

**Case.** One of `games:turns onward`'s ten processes dies with a turn in hand (out of memory). `busy` never comes back
to 0, so every other process goes to `idle`, nobody disconnects, and the run waits for ever
(`scripts/games-turns.mjs:76-88`).

**Where, by what goes wrong.**
- a dead process loses the whole run: `bot-regret.mjs:199`, `deck-pairs.mjs:290`; `bot-kills.mjs:53-57` (its missing
  part file throws once all the others are done)
- a dead process leaves results out without a word: `bot-combos.mjs:51`, `bot-price.mjs:168`
- no time limit from outside, so a game stuck inside one tick holds its slot for ever: `bot-judge.mjs:318`,
  `bot-outs.mjs:120`, `bot-speed.mjs:191`, `bot-versus.mjs:166`, `decision-flags.mjs:464`, `deck-lens.mjs:219`,
  `bot-regret.mjs:189`, `bot-timings.mjs:169`; `bot-diff.mjs:67` gives `runPool` no `timeoutMs`
- done right: `worker-pool.mjs` (threads; 4 tools use it), `bot-field.mjs:333-379` and `bot-census.mjs:413-448`
  (processes: kill, restart, record the loss)

**Same and different.** Each is 25 to 45 lines of "hand a job to a free worker, take its row, hand it the next". The
minutes some of them take are checked between ticks, which is no help to a loop inside one.

**Gain and risk.** The small version gives the first two groups `bot-field`'s handling. The large one is a process twin
of `worker-pool.mjs` for some 15 tools, 400 lines or so fewer. No test covers any: try each on two games, one killed by
hand.

**Size** S for the five that lose or hang, M for one pool. Sure of the code; none of these failures was seen happening.

## 6. An older build reads the new game through stale caches — POSSIBLE BUG

**Case.** `bot:ab --bot v1`, which the `ab-bench` skill gives for a change to `HeuristicBotController`: the three
baseline seats read the working game's state through their own module's caches, which that game never clears. An anthem
that has just landed isn't counted, so they play a little worse than they should, in the new build's favour.

**Where.** Not cleared: `bot-ab-worker.mjs:38-44`, `bot-field.mjs:83-107` (`--old`), `bot-judge.mjs:386, 448, 458`
(`--score-by-base` with `--deals`: the old evaluation scores one game at 1, 2 and 4 rounds). Cleared:
`bot-diff-worker.mjs:41`, `bot-judge.mjs:746, 764, 805`.

**Same and different.** The reason is in `bot-diff-worker.mjs:36-40`: a 7/7 read as 5/5, and a build disagreed with
itself on 17 of 4,226 decisions (`9bf94f6c2`). v2 has mostly been safe since 2026-11-17, because it plans on its own
copy of the state (`fairView`); what it reads of the real one is which hands and library tops are in sight. v1 reads the
live state throughout.

**Gain and risk.** One wrapper in `baseline-build.mjs` that clears the old build before each ask, used by all four.
Check: `bot:ab --bot v1 --base HEAD` should come to 25%.

**Size** S. Sure of the code; small for v2, and not measured for v1.

## 7. Two replays that play another game — POSSIBLE BUG

**Cases.**
- `bot:autopsy` "replays one of `bot:decks`' games exactly", but always on count budgets (`deck-autopsy.mjs:96`), where
  the recent `bot:decks` runs used `--budget work`. For a strong, tooling, random or `--with` deck it throws "no starter
  deck named …" (`:54`).
- The fuzzer's `--log` deals the seed again without `MTG_PLANECHASE`, `MTG_ORDER_TRIGGERS` or `MTG_REPLICA`
  (`random-demo.mjs:186-201` against `random-game-worker.mjs:45, 56, 63, 100-105`), so with any of them set it prints the
  log of another game.

**Also there.**
- `deck-winrates-worker.mjs:40` lists the seat's legal actions before asking it. `docs/bot-methods.md` ("Running them")
  says why not: on the work clock the seat then thinks longer. `bot:losses`, `bot:flags` and the hunt were fixed for it
  on 2026-12-19.
- `--log` prints through `format.mjs` (355 lines), a second copy of the client's `describeEvent` that knows 113 of the
  220 event types and prints the rest as JSON (counted). `scripts/game-replay.mjs:143` already uses the client's from
  Node, so `format.mjs` can go but for its closing summary. (`docs/tooling-gaps.md` still says a script can't import it.)

**Gain and risk.** Keep the budget in each `bot:decks` row, use `findDeck` and the seating of finding 1; share the
worker's `Game.create` options with `--log`. The `--log` text changes shape, and nothing reads it by machine.

**Size** S each. Sure.

## 8. The weight tuner is finished with, and every new weight still pays for it (dead code)

**Where.** `harvest-positions.mjs`, `harvest-worker.mjs`, `harvest-pairs-worker.mjs` and `fit-weights.mjs` (1,164
lines); the `tune` half of `tune-bot.mjs` (`:112, 339-399, 478-547`) and its `gauntlet` and `mixed` opponents;
`engine/src/bot/champions/` (1,067 lines); `bench-log.mjs` with `data/bench-log.jsonl`; `--champion` in
`audit-evaluation.mjs:46-48`, `check-scenarios.mjs:45-47` and `fit-scenarios.mjs:59-61`.

**Why it's dead.** `docs/bot-methods.md:234`: weights are "set by scenarios and sweeps, not by `bot:fit`". The pairs
harvester calls itself a prototype whose labels are too weak to fit on. `COMPLETED.md` (from 2026-10-14) records no run
of any of them, and no skill nor `engine/CLAUDE.md` names `bot:tune`, `bot:harvest` or `bot:fit`. The bench log's six
entries are all from 2026-11-08, and its key can't last anyway: it hashes `cards/shards/`, which every card batch
rewrites (`bench-log.mjs:34`).

**What it costs.** The champions spell out every weight on purpose, so each change to the weights edits 11 frozen files:
23 commits since 2026-10-04.

**Gain and risk.** About 2,500 lines. An old bot is benched by commit now (`bot:ab`, `bot:judge --base`, `bot:field
--old`). Keep `bot:bench` against v1: the `ab-bench` skill uses it across a change of state shape. The champion tests in
`eval-bot-scenarios.test.ts:31-61, 80-87` and `bot-features.test.ts:107-116` go too. `bot-effect-knowledge.md:7` says
the gauntlet stays, so ask the user first.

**Size** M. Sure that nothing current uses it.

## 9. EDHREC's salt score: 1.5 MB nothing uses (dead code)

**Where.** `engine/src/cards/salt-score.ts` (24,741 lines), `engine/data/edhrec-salt.json` (24,760),
`gen-salt-score.mjs` (150), the `gen:salt-score` step in the `refresh-card-data` skill, and a wrong "no consumer yet: an
input for aiming bot removal" at `docs/architecture/engine.md:323`.

**Why it's dead.** Judged on 2026-11-15 and turned down ("Tried" in `docs/bot-methods.md`). The only reader is the
report of that same measurement, `bot-engines-report.mjs:21, 130, 144-148, 229-235, 288`.

**Gain and risk.** 49,500 lines go, half of them compiled by every full build, and a step out of every data refresh.
`bot:engines` loses its salt columns, or goes too (582 lines): its answer is in `bot-next-steps.md`, step 7. No check
covers that `.mjs`, and a stale `dist/cards/salt-score.js` would keep a missed import working here and nowhere else.

**Size** S. Sure.

## 10. Four small copies that have drifted — POSSIBLE BUG in each

- **A quick verify can skip the bot gate after a bot change.** The bots' files are listed at `scripts/verify.mjs:420`
  (and `:408`) without seven modules only the bots use: `card-flow`, `deck-bias`, `deck-reading`, `draw-toll`,
  `handed-round`, `scry-pick`, `ward-price`. A change to one of those alone runs neither the gate nor the server suite.
  `52e651e0d` changed `deck-bias.ts` with none of the listed files.
- **`--seeds 1,3,5`** works in `bot:losses`, `bot:judge` and `bot:outs` (one parser, three copies). `bot:flags` plays a
  single game at seed NaN (`decision-flags.mjs:390`), and `bot:regret` plays none (`bot-regret.mjs:207`).
- **`bot:census --report` has no text for a card with two faces.** `bot-census.mjs:321-330` reads `card_faces`, which
  the snapshot calls `faces`, and looks cards up by their full name only. About 1,000 cards show no text and `--kind`
  can't find them by it. `findCard` in `oracle-snapshot.mjs` does both.
- **A machine slot with no pid in it is never taken over.** `scripts/machine-slots.mjs:76-80` gives up where
  `baseline-build.mjs:27-34` lets such a lock go after five seconds. A run killed between making the folder and writing its
  `pid` (`:73`, `:89`), or a temp cleaner, leaves one, and every verify then waits for ever (`:171`).

**Gain and risk.** Each is a few lines. `npm run verify -- --quick` says which steps it skips.

**Size** S together. Sure of the first three; the fourth is by reading and unlikely.

---

**Read closely:** the bot and deck tools (`bot-*`, `deck-*`, `watch-game`, `second-opinion`, `decision-flags`,
`random-hunt`, `lag-hunt`, the harvest and tune workers), their shared helpers, `random-demo` and the situation fuzzer,
`games-turns`, `game-replay`, `verify`, `machine-slots`. **Skimmed:** `fit-weights`, `themed-decks`, the card tools
(`card-*`, `gen-*`, `needs-vocabulary`, `pool-index`, `set-backlog`, `top-*`), `replica-*`, `prompts`, the manual-check
scripts. **Not read:** `oracle-parse.mjs`, `card-scaffold.mjs`, `gen-cards.mjs`, `gen-oracle.mjs`, `scripts/probes`.
