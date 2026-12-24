# slow: what a big board or a long stack makes the engine do more than once

Line numbers are `engine/src/game.ts`'s unless a file is named. `eval-bot.ts` was being edited as I read, so it is cited by
function. Nothing was run. "Measured" is a share read out of a profile already in `.scratch`:

- **freeze**: `.scratch/freeze/CPU.20261223.033258`, Dovehawks and Sunborns after last night's order fix, 18.7 s.
- **Krenko**: `.scratch/night/prof/CPU.20261221.232637`, v2 on one Krenko turn, 44.1 s.
- **attack**: `.scratch/combat-speed/prof/CPU.20261129.112352`, 100 attackers, before look-aheads kept values, 17.7 s.

Every other figure is my estimate and says so. N is the permanents on the battlefield. No `POSSIBLE BUG` in this area.

## 1. Each trigger made walks the board four times, five when it is doubled

**Mostly done 2026-12-23**, see `game-2.md` 3. Left: `abilityTriggersWatched` (it rebuilds `triggeredGrantSources()` for every
permanent), and `lookBackSources(event)` worked out again for each trigger of a leave event.

## 7. The order triggers are placed in is by kind only for printed abilities

**Where:** `trigger-order.ts`: `triggerPlacementOrder` 287 (`kinds`, 311) and `triggerOrderConflict` 380 (388 and 399);
`placePendingTriggers` 45345, `pendingTriggerAbility` 45443, `triggerOrderConflict` 45480.

**Cost:** three squares are left.
- Kinds are keyed by the facts object, which is cached per ability object. Each delayed or reflexive trigger is its own record,
  so T of them are T kinds, compared one with one.
- `triggerOrderConflict` still compares every pair of triggers. Only a player with "Order my own triggers: when it matters" asks
  it, and that player still has the wait that was fixed last night.
- A trigger that asks for a target stops the placing; the rest go back unordered, and all of them are ordered again after each
  answer.

**Fix:** key kinds by what the facts say; compare kinds (with `first` and the level) in the conflict; keep the order worked out
for what is put back.

**Risk:** replays need exactly the same order. `trigger-order-model`, `trigger-order-when-it-matters`, `trigger-order-cards`.
Size S each. Sure of the first two; the third matters only with many targeted triggers at once.

## 9. About seventy scans for one kind of static still walk the battlefield beside the index

**Where** (a text count: 59 loops over the battlefield, 18 over `staticSourceIds()`, some 16 on the index), by what sets them off:
- **a card drawn:** 80249, 80572, 80594, 80657 and 80985 (twice each), 81082, 81097
- **a permanent entering:** 81271, 81349, 81442, 81623, 81640
- **a token made or a counter put:** 59396, 59532, 82396, 82555
- **damage:** `damageSteps` 74813 and `damageUnpreventable` 75945 (each for the question, then for the damage), 76568
- **life and mill:** 80780; **a death:** 66805, 82643, 82764
- **each tapped permanent in its controller's untap step:** 14118, so tapped x N a turn

**Cost:** events x N for each scan. `staticsBearing` (2026-12-15) was put under the offers and costs, not under these.

**Fix:** `bearing`, or `sourcesBearing` where the scan reads `staticSourceIds()`. Most of these read `replacement`, which every
"enters tapped" land has, so index `replacement.event` too. In the untap step each untap moves the epoch, so find the sources
once a step, as `othersUntapStatics` 14330 does and for its reason (rule 502.3).

**Gain:** only where several scans share one epoch (a draw, an entry, a hit): the index is itself one walk per mutation, so a
scan alone after its event gains nothing in a live game. Unmeasured.

**Risk:** a read inside `moveObject` between a write and the epoch moving. `draw-replacement-*`, `enter-as-copy`,
`left-game-statics`, `play:situations`, the `MTG_CACHE_CHECK=1` fuzzer. Size M, mechanical. Start with draws and entries.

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
