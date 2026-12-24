# bots-main: `controller.ts` (v1) and `bot/eval-bot.ts` (v2)

Line numbers are of commit `dea78bb3f`. Both files were being edited while I wrote this (`landsFetchedBack`,
`pumpsForNoAttack`), so in the working tree the same code sits 30 to 100 lines lower: go by the function names, or by
`git show dea78bb3f:<file>`. All of this was read, not run: each case follows from the code, and no game or test was played
to show it.

v1's faults cost more than they look: v1 makes every attack and block in v2's look-aheads (`CombatRolloutController`),
for our own seat as well as the others.

## 10. Dead code, and settings judged and left off: about 600 lines

Live rooms pass only `timeBudgetMs`, `comboTable` and `trace` (`server/src/room.ts:624`); the scripts take `--options`.

| What | Judged | What goes |
|---|---|---|
| `hideawayFirst` | never called since `3dfe7c9cd` (2026-11-10); the docs call it "v1's alone", but v1 never asked it | `controller.ts:5185-5228` |
| `growthPrice`, `openPrice` | "Tried", 2026-12-17 | `eval-bot.ts:351-367`, 6962-6963, 10760-10776; an expectation at `bot-cautious-attack.test.ts:30` |
| `linesPlayedOn` | "Tried", 2026-12-22 | 428-437, 8940-8955, 9238-9266 in part; `simulateOn` (`simulate.ts:265-281`), called from nowhere else |
| `sharedPlan`, `repeats`, `lightActing` | together, 52 wins of 236 where even is 59, 2026-12-15; made to save time, which the bots no longer lack ("Tried", 2026-12-22) | 368-389, 1072-1085, 1227-1246, 5716-5722, 5780-5791, 6072-6111, 6171-6174; about 150 lines of `turn-plan.ts` (`PlanShare`, `replayWhatPlays`); two tests in `bot-quick-search` |
| `rolloutAttacks` `"v2"`, `"v2-when-v1-holds"`, `"v2-for-setups"` | each at least once, 2026-11-27 to 12-20 (`bot-next-steps.md` 1c, "Tried") | 2647-2650, 2977-2980, 2186-2189, 6248-6286. `BACKLOG.md:68` still lists the last as to do |
| `nearlyDead` | 3 decisions in 17 games, all even; `nearlyDeadGuard` (2026-12-19) guards such boards without it now | 390-404, 6854-6862, 10735-10742. The guard and `NEARLY_DEAD` stay |
| `rolloutDecisions` | level at 75% more time (`smarter-bots.md:750`) | 228-235, 6234, 8778, 9051; a flag in `bot-benchmarks.mjs:45` |
| `dangerHold` | one game for, one against over thirty | 332-344, 6843-6853, 6863-6869. Yours to call: `BACKLOG.md:82` keeps it open |

**Keep:** `LightActingController` and `"acting-lightly"` (`find-card.ts:335`, `bot-price.mjs`); `RealAttacksController` with
its `full` search, which the `AskedAttacksController` being written now extends; `"v2-full"` and `plan: "next-turn"`
(`bot:second --think deep`); the deep horizons, still a backlog item. The two `opposing…` weights are in `bots-rest.md`
finding 10.

**Gain and risk.** Fewer branches in `planLines`, `attackClimbed` and `decide`, where the next fix goes. Every one is off, so
`bot:diff` must read 0 and the gate can't move; the build finds what is left behind.

**Size** M. Very sure.

---

Read closely: `eval-bot.ts` nearly whole; `controller.ts` from `payoffFirst` (2893) to the end but for the dungeon and scry
answers (8380-8460). Skimmed: `controller.ts` before that (the interfaces, `AutomaticController`, `ScriptedController`,
`RandomController`). Outside, only what these two call: parts of `combat-math`, `simulate`, `turn-plan`, `open-kill`,
`damage-proof`, `untap-plans`, `target-polarity`.
