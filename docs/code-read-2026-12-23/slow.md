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

## 2. The bots' swing back walks the board for every creature that could attack, and works the same permanents out two or three times

**Where:** `bot/combat-math.ts`: the filter at 1048 (`goadersOf` for each creature, added 2026-12-22 in 5390b1932), with
`goadingStatics` (`goad.ts` 54); `manaToAttackWith` 635, reached twice through `commandersCastable` 677 (from
`commandersToCome`, called at 1028, and `comingStatics`, called at 1041), and again at 664 and 1438; `combatCreatures` 183.
Read by `crackbackByOpponent` 1149, `swingFrom` 1480 and `opponentsLethalAlone` 1502.

**Cost:** opponents' creatures able to attack (a token stack counts up to 30 times) x N, for each reading, with three or more
players left. Besides that, each opponent's permanents are worked out in full once by `combatCreatures`, twice more while its
commander is in the command zone, and once more behind an attack tax. `goadingStatics` is memoized, but only inside an open
cache region, and nothing opens one here: `combatCreatures` opens its own and closes it, and the boards being read are results
of a look-ahead that has ended, so nothing is kept. `EvalBotController`'s attack `score` takes one such reading for nearly
every attack it weighs, several on a dangerous board.

**Fix:** `withComputedCache(() => ..., state)` round the bodies of those three functions. Each reads one state, and the
end-of-turn copy (1162) already goes through `suspendComputedCache`. Not round `score` as a whole: its helpers read `held` as
well as `after` (`heldSwings`, `heldThrough`), and a region answers for whichever board it was opened on.

**Gain:** on every multiplayer bot attack, not only huge boards. Unmeasured: the profiles are older than the goad line or
aren't of attacks. By count, 40 such creatures among 120 permanents is about 5,000 looks a reading, 150 among 300 is 45,000.

**Risk:** low, these are pure reads; the bots should choose the same moves. `bot-swing-back*`, `bot-opponents-outlived`,
`bot-coming-commander`, `bot-activated-reach`, and `bot:diff` with no differences on count budgets. Size S. Very sure of the
cost, not of how much it is worth.

## 3. A live attack works the whole board out again for each attacker, twice; the offer walks it for each permanent

**Where:** `declareAttackersStep` 16303 (the filter at 16306); `decisions/attackers.ts`, the `whyCannot` loop that calls
`whyCannotAttack` for each attacker declared, and the offer's loop over every battlefield permanent (81-86);
`combat/eligibility.ts`: `legalDefendersUncached` 296, `whyCannotAttack` 384 (asks `legalDefenders` at 430 and
`nearestOpponentRule` 761 at 437), `defendersForAttacker` 1131.

**Cost:** `legalDefenders` reads the types of all N permanents. Outside a region each `whyCannotAttack` opens an empty one, so
a live game computes attackers x N characteristics as the step begins and the same again to check the declaration. The offer
runs inside `legalActions`' region, so there it is N x N cheap reads (every permanent is asked, the opponents' and the lands
too) plus two walks for each attacker and defender. `decisions/blockers.ts` got one region for its offer (61); this side didn't.

**Fix:** one region round the step's filter and one round the validator's checks; `legalDefenders` and `nearestOpponentRule`
once a player through `computedCacheMemo`; skip what the player doesn't control before asking.

**Gain:** measured, `whyCannotAttack` was 5.9% of the attack run (3.2 the validator, 1.8 the step). Look-aheads have kept values
since; a live game doesn't. Estimate for 100 attackers on 300 permanents: 30,000 computations each time, 0.06 to
0.5 s (at 2 µs for a plain token, or the work meter's 16, which counts what is done around one too).

**Risk:** the tax check at the validator's end plans payments, so leave it outside the region. `attack-*`, `goad-*`,
`combat-company`, `attack-only-nearest`, the `MTG_CACHE_CHECK=1` fuzzer. Size S. Very sure.

## 4. An ability leaving the stack looks through the whole stack

**Where:** `rememberDepartingAbility` 40769, called by `removeAbilityFromStack` 40755 for every ability that resolves or is
countered.

**Cost:** half the square of the stack. It asks whether anything on the stack has this ability as its `triggerObject`
(Illusionist's Bracers, 2026-10-03). For 17,000 triggers that is about 144 million lookups, for the 68,000 of the Family Matters
case 2.3 billion: a few seconds and a minute or more, by estimate. No cache applies, since the stack changes each time.

**Fix:** a trigger that names an ability went on the stack after it, so only the entries above its own place need looking at,
and there are none when the top one resolves. Find that place with `lastIndexOf`: `indexOf` starts from the bottom.

**Risk:** something put under the ability it names. Abilities are only ever pushed on top (35132, copies 62201); the one thing
put lower is a copy of a spell (`placeSpellCopy` 60865). Leave the like scan in `ceaseSpellCopy` 40737 whole: it asks about
targets too, and a spell can be pointed at one above it (a redirected counterspell). `ready-now-features` (the Bracers),
`copy-ability-count`. Size S. Very sure.

## 5. A live game checks state-based actions twice after every resolution

**Where:** `passPriority` 38157, then `prepareForPriority` 13320 with nothing in between on the usual path;
`runStateBasedActions` 78441.

**Cost:** one extra sweep a resolution: about forty walks, and every permanent worked out again, since each sweep opens an empty
region. `isSettled()` exists for this, and `tick` (9519) trusts it in a live game, but `runStateBasedActions` has
`!computedValuesKept() ||` in front of it, so only look-aheads skip.

**Fix:** drop that condition. `settledAt` is cleared by each action from outside (3959) and by the pass that resolves (38146),
so only a second check within one action is skipped, and only if the epoch hasn't moved.

**Gain:** `bot-gaps.md` has a trigger taking about 1 ms to resolve at 260 permanents, both sweeps in it: up to half of that, by
estimate.

**Risk:** a field written between the two checks with no announcement. `assertSettled` makes each skipped check anyway under
`MTG_CACHE_CHECK=1` and throws if it changes anything, so a fuzzer night settles it. The condition came in with the feature
(2b72bac93) and nothing says why. `state-based-timing`, `stack-and-sba-audit`. Size S. Sure of the cost, fairly sure it's safe.

## 6. A permanent's snapshot walks the board four to six times, at every entry, counter, block, attack and hit

**Where:** `takeLastKnown` 83432: `attachmentsOf` (`filter.ts` 2641) and `attachedNow` 83353 ask the same question one after the
other; `goadingStatics` (`goad.ts` 54); `greatestClausesMet` 83373; `inCombatAlone` (`state.ts` 9097) up to twice. Taken by
`recordJournal` 70995, 70998, 71017, 71087, 71131, 71149, 71206, 71219, and by `journalAttack` 17578 and 17585.

**Cost:** events x N. The comment above it says "once per departure ... never over the whole battlefield", which was true before
the journal took snapshots. A live event has no region open, so the goad memo keeps nothing. The filter clauses `equipped`,
`enchanted`, `modified` and `attachments` (`filter.ts` 4581, 4643, 4647) make the same walk for each permanent they are asked
of, so a static or a count using one is N x N.

**Fix:** one index per mutation, host to what is attached, read by all of those; `staticsBearing(..., "goads", true)` in
`goadingStatics`; the greatest-power clauses listed once per mutation.

**Gain:** measured, these walks are 5.5% of the attack run (`takeLastKnown` whole is 22.9%).

**Risk:** a write to `attachedTo` read again before the epoch moves. `last-known-information`, `dies-greatest-power-lki`,
`goad-*`, the `MTG_CACHE_CHECK=1` fuzzer. Size S for the snapshot, M with the filters. Sure.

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

## 8. A state-based check makes some fifteen walks for things hardly any board has, and reads every library

**Where:** `runStateBasedActionsUncached` 78611: `refreshStaticNames` 78514 (two walks, two `JSON.stringify` a permanent),
`refreshStaticCopies` 78569, `removeStrayCardCopies` 86186 (every hand, library, graveyard and exile), `grantEnduringStories`
86275, `grantCitysBlessings` 86322 and `startEngines` 86388 (each once a player), the protector loop 78717, `checkSectors` 10583,
`checkStateTriggers` 78953.

**Cost:** rounds x (15 N + every card in the game), at each check. The characteristics are cached inside the sweep; whether the
board has any such card is not. The token walk was cut for this reason (`tokensLeftBattlefield`, comment near 78905).

**Fix:** one walk per mutation that notes which of these are about (storied, ascend, start your engines, space sculptor, a static
that sets names or copies, battles, state triggers), and a list of stray copies kept as `tokensLeftBattlefield` is.

**Gain:** measured, about 6 of the 25 points state-based checks take of the Krenko run.

**Risk:** a keyword granted rather than printed, so the note has to read what the walks read now. `ascend`, `storied`,
`cast-copy-of-named-card`, `become-unprepared`. Size S to M. Sure.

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

## 10. Every mana payment planned walks the battlefield for power-up costs

**Where:** `otherCardCosts` 36270 (loop 36310), called for every plan by `manaPlanningView` 36259.

**Cost:** payments x N, and one `legalActions` on a wide board plans hundreds. Its neighbours (`manaSources`, `lifeForPipsOf`,
`deckColors`) are memoized per region; this loop was added on 2026-11-28 (9190b972a) and isn't.

**Fix:** keep the battlefield's part with `computedCacheMemo`, by player; the card being paid for stays outside it.

**Gain:** unmeasured, and small on a board of token stacks (0.1% of the Krenko run). `bot-spare-pool`, `cost-pipeline`. Size S.
Very sure.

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
