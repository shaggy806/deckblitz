# bots-main: `controller.ts` (v1) and `bot/eval-bot.ts` (v2)

Line numbers are of commit `dea78bb3f`. Both files were being edited while I wrote this (`landsFetchedBack`,
`pumpsForNoAttack`), so in the working tree the same code sits 30 to 100 lines lower: go by the function names, or by
`git show dea78bb3f:<file>`. All of this was read, not run: each case follows from the code, and no game or test was played
to show it.

v1's faults cost more than they look: v1 makes every attack and block in v2's look-aheads (`CombatRolloutController`),
for our own seat as well as the others.

## 1. POSSIBLE BUG: v2's attack search takes our own creatures for the blockers of a Siege of ours

**Case.** We control Invasion of Zendikar (3 defense counters), protected by Bob, who has nothing untapped. For a 3/3 of
ours sent at the Siege, `estimate` looks for blockers among *our* untapped creatures, the attacker itself included, and
finds one that kills it. So the attack ranks as blocked and fatal, no better than one at the best-guarded player, and a
round of the climb plays out only its eight best moves. Also: one token is taken to finish any Siege, so the number that
does is never tried, and an attack at Bob and at the Siege earns the bonus for spreading over two opponents.

**Where.** v2: `eval-bot.ts:6991-6994` (`defendingPlayer`), read at 6952, 7011, 7070, 7211, 7254; `:7055-7062`
(`toFinish`, loyalty only); the same line again at 8213-8216 (`opponentPump`). v1: `controller.ts:10344`, and 9923-9928
(`defenderValue`, loyalty or defense). The shared rule: `combat/eligibility.ts:334`, `defendingPlayerOf`.

**Same and different.** Both ask who defends an attacked permanent and what finishes it. `f143f68d7` (2026-12-22) moved v1
to `defendingPlayerOf`, a battle's protector (rule 310.9d), because it "took our own creatures for the blockers of a
battle of ours". v2's copy, from September, was left.

**Gain and risk.** Two small edits; only boards with a battle change (36 Sieges in the pool). `bot-attack-targeting` and
`bot-planeswalker-attack` tests, the gate, and one new test with that board.

**Size** S. Very sure.

## 2. POSSIBLE BUG: v1 decides whether an attacker would die by a short list of its own

**Cases**, each with every opponent holding such a creature:
- An indestructible attacker: Ulamog, the Ceaseless Hunger stays home from a Typhoid Rats.
- Evasion other than flying and menace: Dauthi Voidwalker (shadow, 3/2) stays home from an untapped Grizzly Bears, and a
  creature carrying Sword of Feast and Famine from a green 5/5. Neither can block it.
- An indestructible blocker in a gang counts as lost: an indestructible 4/4 and a 1/1 don't double-block a 4/5, though
  only the 1/1 can die.
- Poison: eight infect power at a player on 8 life reads as a kill and everything goes; ten at a player on 40 doesn't,
  because 10310 wants damage as high as the life before it asks `isLethal`.

**Where.** `controller.ts:10334-10396` (`wouldDieAttacking`), 10771-10790 (`gangLoss`), 10289 and 10310 (`lethalCheck`).
v2's attack ranking forgets indestructible too: `eval-bot.ts:7012-7014`. The full answers are beside them: `canBlock`,
`damageThrough` and `isLethal` from `combat-math.ts`, already imported (`open`, 16 lines above, uses `canBlock`), and
`damageProofHere` at `controller.ts:10426-10435`, which learned about indestructible on 2026-12-08 (`8cfa16b7c`).

**Isn't it deliberate?** Its comment calls it crude because v2 does the real arithmetic. But it makes the attacks in every
look-ahead, and flying, menace and gangs have been added to it one report at a time. When a v2 attack in the rollouts was
judged and left off, the menace gap was closed in v1 instead (`docs/plans/bot-next-steps.md`, 2026-11-27); these are the
same gap.

**Gain and risk.** An equip, a pump or a protection spell is scored with the attack it allows. Every look-ahead can move:
the gate, `bot:diff`, then `bot:judge --kind attacks`; `heuristic-bot`, `damage-proof`, `bot-poison-math` and
`bot-attack-targeting` tests. `bots-rest.md` finding 3 has the indestructible half across the helpers: do them together.

**Size** S for indestructible, M with `canBlock` in place of the keyword list. Very sure of the differences; what they are
worth is for the judge.

## 3. For each pair of blockers, the whole battlefield is searched for a damage shield

**Where.** `damage-proof.ts:101-150` walks every permanent for one creature. Asked at `controller.ts:10378-10380` for each
blocker, for each attacker and each player it could attack, and in `gangLoss` (10780-10789) up to four times a pair, from
the pair loops at 10385-10394 and 10550-10561. `blockersFor` keeps the answers (`damageProofHere`); `gangLoss` goes past them.

**Cost.** Counted, not timed. On the wide board of `COMPLETED.md`'s 2026-11-29 entry (100 attackers, three players of 30;
say 200 permanents), where no one blocker kills an attacker, one v1 attack makes 9,000 walks, 1.8 million permanents, where
90 would do. Blocking, 20 free creatures are 190 pairs, up to 760 walks for each attacker. Nearly no board has such a static.

**Also in those loops.** `safeOf` is worked out twice an attacker with a planeswalker out and three times behind a tax
(10016, 9987, 10122). `blockersFor`'s pairs run over a token stack's units, up to two for each attacker, and build a string
a pair to skip the repeats (10550-10554): 40 attackers and a big stack are 3,160 strings an attacker for one real pair.

**Gain and risk.** Walk `staticsBearing(state, registry, "replacement")` (`characteristics.ts:7145`, the index
`prohibitions.ts` uses) and hand `gangLoss` the kept answers. No answer changes, so `bot:diff` should read 0;
`damage-proof` tests. `bots-rest.md` finding 6 has the same walk.

**Size** S. Very sure of the count.

## 4. POSSIBLE BUG: four places ask about the swing back by an older recipe, or not at all

- **`swingers`** (`eval-bot.ts:10819-10827`) is `opponentsLethalAlone` (`combat-math.ts:1502`) as it was in November. It
  doesn't know creatures that are one only on their controller's turn, ones handed round, commanders on their way back,
  activated damage, attack taxes, creatures we goaded or Platinum Emperion, all added to the other since. *Case:* we have
  taken 18 from Bob's commander, Slicer, High-Speed Antagonist, an artifact on our turn, and hold an instant. The guard has
  us dead to it, `swingers` names nobody, so `swingEnd` plays Bob's turn with v1's careful attack. We may "live", and then
  tapping our last blocker isn't refused.
- **`answersToKeep`** (`eval-bot.ts:1374`) reads the crackback with no kill shot and no margin; `openToCrackback` (1439-1447)
  reads it with both, in the same decision. *Case:* 20 life, no blockers, 4 power acting next and 22 after: 26 comes through
  by the one and 15 by the other, so the discard keeps no removal on a board the same search calls lost.
- **`activationTapsIntoCrackback`** (`controller.ts:6845-6851`) says it uses v2's arithmetic at v2's thresholds. It hasn't
  since the kill shot was added on 2026-10-26.
- **Untap plans** (`eval-bot.ts:4267-4297`) skip both checks a batch gets just above (4236-4246): that we live through it,
  and that it doesn't leave us open (`tapGuard`). `continuePlan` (4961) doesn't ask either. *Case:* Dramatic Reversal with
  mana creatures as our only blockers, tapped again for the spell it pays for.

**Gain and risk.** One function that takes the weights, called by the first three; the batch's three lines in the fourth.
Tests: `bot-outs-guard`, `bot-swing-back-roamers`, `bot-opponents-outlived`, `bot-untap-rituals`, the gate's two Aetherize
scenarios and the discard one at `scenarios.ts:8868`.

**Size** S. Very sure of the differences; the first two matter most.

## 5. POSSIBLE BUG: how hard creatures hit is printed power in eleven places and combat damage in the rest

**Case.** 40 life at a table of four, facing Arcades, the Strategist (3/5) and six 0/7 walls: 45 damage a turn.
`holdsWipeForMore` reads 3, under its danger line of 20, so v1 doesn't cast Wrath of God and it isn't even a candidate for
v2 (`eval-bot.ts:4837`).

**Where.** By `c.power`: `controller.ts:3710` (`lifeToSpend`), 6079 (`holdsLandWipe`), 6311 (`holdsWipeForMore`), 6354-6357
(`answersTheirAttack`, which also skips every defender), 6393 (`bounceWaits`), 6598 (`wipeClearsTheWay`); `eval-bot.ts:1372`,
1906 (one hit from 21), 6642, 8330 (`clearsTheWayToKill`), 10469. By `combatDamageOf`: v1's attacks and blocks, and
`attackComing` (`controller.ts:5676-5685`), which is `bounceWaits`' own sum done right.

**Same and different.** Each adds up power times stack size over somebody's creatures. `attackersFor` says why that is wrong
(9950: "a 0/4 wall under Arcades, the Strategist deals 4"), and the crackback reads Felothar, Arcades and Doran after a kept
game (2026-12-19).

**Gain and risk.** One "what these would hit for". Only toughness decks move. `bot-wipe-hold`, `bot-clear-the-way`, the gate.

**Size** S. Very sure.

## 6. POSSIBLE BUG: v2's land search looks at one land of each name, wherever it lies

**Case.** Jeska's Will exiles a Forest we may play this turn only, and there is a Forest in hand. v1's pick is the first
offered, the hand's; the other is dropped by name without a look, and is lost at the end of the turn. The same with a
Forest in the graveyard under Ramunap Excavator.

**Where.** `eval-bot.ts:3883-3895` (`reachByName`) and 3904-3914 (`seen`), by name. `controller.ts:4282-4302`
(`castableAfterPlay`), by name, owner, zone and face, because "a land played from the graveyard leaves the hand whole".

**Gain and risk.** Use v1's key in `seen` and drop `reachByName`, which repeats v1's memo. A few more looks where lands lie in
two places. `bot-land-choice`, `bot-land-pick`, `bot-fetch-lands`.

**Size** S. Very sure that it isn't looked at.

## 7. POSSIBLE BUG: "not a copy of our own legend" is written three times, and two forget copies that aren't legendary

**Case.** Spark Double ("... and it isn't legendary") with Krenko, Mob Boss and a Llanowar Elves of ours: v1 copies the
Elves, so every look-ahead prices the cast as a second Elves. Irenicus's Vile Duplication, Multiversal Recruitment and
Quantum Misalignment the same.

**Where.** `controller.ts:4591-4612` (`toCastSpell`) and 8310-8343 (`chooseCopy`, whose `_source` is unused);
`eval-bot.ts:4605-4608` (`copyTargets`) asks `copiesUnlegend` (`copy-targets.ts:49`) and is right. None asks
`exemptFromLegendRule` (`characteristics.ts:8458`: Sakashima of a Thousand Faces, Mirror Gallery).

**Gain and risk.** One `legendWouldGo(object, exceptions)`. `bot-copy-legend`, `bot-first-listed`, `bot-copy-targets`.

**Size** S. Very sure. v2's own choice as Spark Double enters plays the options out, so given time it is right.

## 8. POSSIBLE BUG: a permanent's types and abilities read by its card's front name

**Cases.** Kazandu Mammoth played as its land, Kazandu Valley: `cyclesNeededLand` and `keepFirstInHand` don't count it as a
land, so with six others out and none in hand a cycling land is still held; and `bestLand` and `holdsCreatureFetch` take it
for a landfall permanent. Phantasmal Image as Young Pyromancer: `castPayoff` finds no payoff, and `castForItsTriggers`,
asking the same by `rulesTextName`, finds one.

**Where**, permanents on the battlefield by `object.cardName`: `controller.ts:2775`, 3216, 4744, 5003, 5080, 5114, 5131, 5242,
6635; `eval-bot.ts:1323`, 3192, 3216, 5090, 5176, 5193, 8350, 8633, 9566, 10084, 10914. The same files use `rulesTextName` or
`computeCharacteristics` for the same questions some forty times (`castPayoffNow`, 2802, is the twin of 2775).

**Gain and risk.** `engine/CLAUDE.md`'s two-names rule, broken here one step further. Two small helpers, a permanent's text and
a player's lands. Boards with copies, flipped cards and two-faced lands move: the gate, `bot-land-pick`, `bot-engine-worth`.

**Size** S to M. Very sure of the reads; each one alone is small.

## 9. v1 builds every cast up to seven times a decision, and its first two picks skip its own holds (POSSIBLE BUG)

**Where.** `propose` (`controller.ts:9576`) builds each cast for `payoffFirst` (9618), again for `reducerFirst` (9627) and
again for `payoffBeforeWipe` (9644), and asks `wouldCast` twice (9626, 9633), which builds it at 7954 and 8001 each time, and at
8008 with an X. Each build ranks every legal target. `reducerFirst` and `payoffBeforeWipe` need only the card until they find
a reducer or a wipe, and 8001 builds before asking whether the spell counters anything.

**The skip.** `payoffFirst` and the landfall pick (9601-9607) are filtered by `taxWouldKill` alone, `reducerFirst` right below by
`wouldCast`. *Case:* our main phase, Leyline of Anticipation out, a trigger of ours on the stack, mana for Beast Whisperer and
a creature after it: `waitsForTheStack` holds every sorcery-speed spell, and `payoffFirst` casts the Whisperer all the same.

**Gain and risk.** Build each cast once, on demand. This is the seat that plays our turn on under `"acting"`, where v1's
reading was 39 s of a 160 s turn (`simulate.ts:808-811`); how much of that is building, nobody has measured. Building once
changes nothing in play; closing the skip does, so do them apart: `bot-payoff-first`, `bot:diff`.

**Size** S. Very sure of the count (seven for a targeted instant or sorcery that isn't held, nine with an X), not of the
seconds.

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
