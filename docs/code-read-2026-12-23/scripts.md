# scripts: `engine/scripts` and the root `scripts`

Nothing was run on the engine. Where a finding says "counted", the number comes from reading data files and sources
(`games/`, `captures/`, `spellbook-combos.json`, `pool-index.jsonl`, `git log`). Paths without a folder are in
`engine/scripts/`.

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

## 5. Twenty-five hand-written pools

**Partly done 2026-12-23**: a process that dies loses its own job and says so in `games:turns onward`, `bot:regret`, `bot:kills`,
`bot:combos` and `bot:price`; `bot:field` and `bot:census` did already. Left:
- a dead process still loses the whole run in `deck-pairs.mjs` (its result is needed further down);
- no time limit from outside, so a game stuck inside one tick holds its slot for ever: `bot-judge.mjs`, `bot-outs.mjs`,
  `bot-speed.mjs`, `bot-versus.mjs`, `decision-flags.mjs`, `deck-lens.mjs`, `bot-regret.mjs`, `bot-timings.mjs`; `bot-diff.mjs`
  gives `runPool` no `timeoutMs`;
- one process twin of `worker-pool.mjs` for some 15 tools, 400 lines or so fewer (size M).

## 7. The fuzzer's log prints through a second copy of the client's

`--log` prints through `format.mjs` (355 lines), a second copy of the client's `describeEvent` that knows 113 of the 220 event
types and prints the rest as JSON (counted). `scripts/game-replay.mjs` already uses the client's from Node, so `format.mjs` can go
but for its closing summary. (`docs/tooling-gaps.md` still says a script can't import it.) The rest of this finding is fixed.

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

