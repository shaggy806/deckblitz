# slow: what a big board or a long stack makes the engine do more than once

Line numbers are `engine/src/game.ts`'s unless a file is named. `eval-bot.ts` was being edited as I read, so it is cited by
function. Nothing was run. "Measured" is a share read out of a profile already in `.scratch`:

- **freeze**: `.scratch/freeze/CPU.20261223.033258`, Dovehawks and Sunborns after last night's order fix, 18.7 s.
- **Krenko**: `.scratch/night/prof/CPU.20261221.232637`, v2 on one Krenko turn, 44.1 s.
- **attack**: `.scratch/combat-speed/prof/CPU.20261129.112352`, 100 attackers, before look-aheads kept values, 17.7 s.

Every other figure is my estimate and says so. N is the permanents on the battlefield. No `POSSIBLE BUG` in this area.

## Read and left out

Real, but I couldn't show they cost anything: questions about the turn walk a whole round's journal (`journal.ts` 914, 945,
1005; `timingCount` 43506); `withEnterBatch` copies the list of what is still to enter for each one entering (43083);
`spellHasSplitSecond` walks the board for each spell on the stack at every offer (`characteristics.ts` 3222).
`Game.fromSnapshot` copies the state once a simulation and repeats nothing, and the mana planner is already tuned.

**Read closely:** `emit`, `detectTriggersUncached`, the doublers, `queueTrigger`, `placePendingTriggers`, `trigger-order.ts`, the
state-based check, `takeLastKnown` and `recordJournal`, the caches in `characteristics.ts`, `change-kinds.ts`, attack eligibility,
the attackers' and blockers' decisions, `simulate.ts`, `state-shape.ts`, `journal.ts`, `goad.ts`, the swing back in
`combat-math.ts`. **Skimmed:** `legalActions` and the activations, `mana-payment.ts`, `dealDamage`, `features.ts`, `filter.ts`, the
attack search in `eval-bot.ts`. **Not read:** the rest of `eval-bot.ts` and `controller.ts`, `view.ts`.
