# effects: effect kinds, filters, targeting, triggers, and everything that walks an `EffectSpec`

Lines are the working tree's on 2026-12-23, HEAD `dea78bb3f`. Another session has uncommitted changes in `controller.ts`,
`target-polarity.ts` and `bot/eval-bot.ts`, so go by the function names there. Card counts come from plain scripts over `engine/.cache/pool-index.jsonl`. **Nothing was
run**: no build, test or game; every case below is worked out by reading. Where another report has the same thing, I give
only what it lacks.

## 1. The declare-blockers stop doesn't see modal spells, nor most damage prevention — POSSIBLE BUG

**Case.** You attack with "pass through combat" on, nothing blocks, and you hold Boros Charm with the mana up. The window
is passed for you. A plain "target creature gains double strike" would have kept it. The same goes for Pass turn pressed,
an attack at you and Inkshield in hand; with Darkness the window stays.

**Where.** `combat/bears-on-combat.ts:23` (`BEARS`), `:146` (`castBearsOnCombat`); `game.ts:6644` (`canChangeCombat`,
6656-6658); read by `server/src/room.ts:1782` (`holdsForCombat`). Sibling: `effect-worth.ts:1306` (`combatOnly`, 1316),
`bot/combat-math.ts:1234` (`freeFogOf`).

**What.**
- A targeted modal spell (`castModal`, 535 of them) has no `effect`, and its offer keeps its targets under
  `castModal.modes` with `targetOptions` empty (the doc on `castModal` in `actions.ts` says so). `canChangeCombat` reads
  only those two, so none counts. **306 castable at instant speed have a mode that should**: Cryptic Command, Kolaghan's
  Command, Abrade.
- A half or an Adventure is read by the main card's definition. That hides 8 instant faces that have no target on the
  battlefield to give them away (Dispersal, Revel in Silence).
- `BEARS` has 100 of the 337 kinds. Missing: `damage-rule` (25 instants, 21 abilities: Inkshield, Obscuring Haze, Riot
  Control), `adapt` (24 abilities; `monstrosity` is in), `become` over a filter (7 instants, 13 abilities: Flatline,
  Mirror Entity), `end-the-turn` (Time Stop).
- v1's own "is this only for a combat" knows a `damage-rule` only with `players: "you"`. Fog is held for an attack; Ethereal
  Haze, Obscuring Haze, Snag (a `by`, no `to`) and Defend the Hearth (`"each"`) are not.

**Fix and risk.** Read the offered modes' targets and effects, and the offered face; add the kinds. `become` on its own
source must count only while that creature is attacking or blocking, or crew and man-lands (most of the 386 abilities that
are a `become`) hold the window. Risk: people stopped more often. Tests: `can-change-combat.test.ts`, the stops in `room.test.ts`,
`bot-combat-only.test.ts`.

**Size** S. **Sure.**

## 2. "How much will this deal" and "how many cards will this take" add up both halves of an either/or — POSSIBLE BUG

**Case.** Galvanic Blast deals 4 or 2 and is read as 6, so the bots count a 5/5, or a player on 6, as killed by it.
Mysteries of the Deep draws 3 or 2 and is read as 5: with an opposing Sheoldred, at 10 life, it looks lethal to cast.

**Where.** `target-polarity.ts:2546` (`slotDamage`), `:2530` (`knownAmount`); `effect-worth.ts:1147` (`forcedLibraryLoss`),
`:1176` (`pendingLibraryLoss`). They feed `controller.ts` 4653, 5053, 5323, 5402, 5836-5927, 6923 and 8200,
`bot/eval-bot.ts:2000` and `bot/finishing.ts:56`. Right already: `bot/features.ts:1854` `mostPerFiring`, `:1240`
`drawsPerFiring`, `card-flow.ts` `cardFlowGain`.

**Same and different.** All visit the whole tree. These two sum every node; the others take one branch. Too high on 23
abilities for damage (Arrow Storm 9, Lightning Surge 10, Court of Ire 9) and 32 for cards. Two smaller faults beside it:
- `knownAmount` counts a token stack as one permanent, and drops `forTarget` / `forPlayer` / `times` beside a `countOf`:
  Anathemancer counts our nonbasic lands, not its target's.
- `pendingLibraryLoss` counts an ability on the stack once though it may stand for several identical triggers
  (`stackCount`, `game.ts:46449`). `controller.ts:5927` multiplies.

**Fix and risk.** One reader of exclusive branches (then/else, won/lost, table rows, modes): the smaller for damage, since a
kill counted on has to happen, and the larger for cards lost. Bot choices move: `target-polarity.test.ts`,
`bot-own-stack-targets.test.ts`, `bot-library-pending.test.ts`, the gate, a `bot:diff`.

**Size** S. **Sure** of the reading; the effect on play isn't measured.

## 4. Two effect kinds put a permanent on the bottom of its owner's library — POSSIBLE BUG

**Case.** Condemn on a mutated creature: its owner should choose the order its cards go in (rules 730.3a, 401.4) and isn't
asked. Griptide on the same creature asks.

**Where.** `put-on-bottom-of-library`: `effects.ts:4414`, 23826, `game.ts:51771`. `put-on-library` with `position:
"bottom"`: `effects.ts:7094`, 25136, `game.ts:49929`, 71338 (`putOnLibrary`), 71373 (`placeInLibrary`).

**Same and different.** About 16 cards use the first (Condemn, Bant Charm, Hide, Proteus Staff, Eternal Isolation), 49 slots
the second, and the scaffolder writes only the second. The owner's ordering went into `placeInLibrary` alone (`88bfd4613`,
2026-11-30). The bots mostly know only the second: `bot/features.ts:1054` (`isRemoval`, `answersAPermanent`), `:1323`,
`bot/aim.ts:39`, `bot/asks-answer.ts:71`, `target-polarity.ts:2732`, `cost-acts.ts:52` and 235, and two scripts. So
Condemn isn't a removal spell to them.

**Fix and risk.** Have the first kind's case call `putOnLibrary(…, "bottom")`, then turn its cards over and delete it. Keep
three things it does: it acts only on something still on the battlefield, splits one token off a stack, and announces
`cards-put-on-bottom` (U.S.S. Farragut's "When you do"; the other announces it only for a spell). Tests:
`merged-leaves-audit.test.ts` (copy its Griptide case), `precon-bulk-4.test.ts`, `target-polarity.test.ts`.

**Size** M with the cards, S for the call alone. **Sure.**

## 5. What a thing on the stack will do is worked out twice, and so is what our own stack will remove — POSSIBLE BUG

**Cases.** (a) Undead Butler's "When you do, return target creature card" is read as the card's first trigger, "mill three
cards", so v1 counts three cards off its library that aren't going. (b) With a removal of ours already on the stack, v2's
ranking of targets doesn't know a Saga chapter's, and v1's other reading doesn't know a bounce or a tuck.

**Where.** The engine's own: `game.ts:40221` `stackAbilityOf` (delayed, reflexive, granted, then printed). The bots':
`target-polarity.ts:2579` `stackEffectOf` and `:2669` `stackSlotsOf`. Then `controller.ts:2722` `doomedByOurStack` and
`target-polarity.ts:2695` `leavingByOurStack`; and `damageOnStack` 2614 with `damageOnStackAtPlayers` 2643.

**Same and different.** Delayed and reflexive abilities are made with `abilityIndex: 0` (`game.ts:45700`, 49531), and
`stackEffectOf` looks that up on the card. Five callers check for it first; `effect-worth.ts:1181` and `controller.ts` 5636,
5670 and 9428 don't, and nobody checks `grantedAbility`. 12 cards have a first trigger that draws or mills beside such an
ability. `stackSlotsOf` leaves out chapters, `stackEffectOf` reads them. `doomedByOurStack` (October) knows destroy, exile,
lethal damage and chapters; `leavingByOurStack` (December) any decisive harm, no chapters or damage. v1's aim runs both.
The two damage maps are the same 20 lines but for the target's kind.

**Fix and risk.** `stackEffectOf` returns the delayed or reflexive effect the object carries, and nothing for a granted one;
one "what our stack takes". `bots-rest.md` 2 has its other hole, overload. Tests: `bot-own-stack-targets.test.ts`, the
bot scenarios.

**Size** S to M. **Sure.**

## 6. "Order my triggers when it matters" asks about two copies of one ability — POSSIBLE BUG

**Case.** Two Evolution Sages and any other landfall trigger: "Evolution Sage and Evolution Sage each change what the other
uses, so the order changes the result." It doesn't; `asksTriggerOrder`'s own comment says copies of one ability go in any
order (`game.ts:45456`). That check only spares the player when *all* the waiting triggers are one ability.

**Where.** `trigger-order.ts:380-392` (`triggerOrderConflict`), called from `game.ts:45470`.

**What.** The pair test never skips two triggers with the same facts, and any ability that both gives and wants one thing
conflicts with its own copy: 933 of the pool's 18,282 triggered abilities (proliferate, looting, mentor).
`triggerPlacementOrder` (287), rewritten by kind last night, does skip them. The square cost of this loop is `slow.md` 7.

**Fix and risk.** Compare each pair of kinds once and skip a kind with itself, which settles both. Fewer questions, no other
change. Tests: `trigger-order-model.test.ts`, `trigger-order-when-it-matters.test.ts`.

**Size** S. **Sure.**

## 7. `effect-worth` credits us with what another player does — POSSIBLE BUG

**Case.** Eumidian Wastewaker: "you and defending player each discard a card or sacrifice a permanent". The defending
player's half is counted as a second loss of ours.

**Where and what.**
- `effect-worth.ts:693`: `as-player` is passed through with us still as "you", though inside it "you" is its `who`
  (`effects.ts:3516`). 21 abilities reach it (Feast of Worms, Wheel and Deal, Kozilek's Command). Recurse with that player
  as `controller`.
- `about-player`, which the engine wraps round each choice of an opponent (`effects.ts:19588`), isn't read, so all opponents
  tie at 0 and the first listed is taken.
- `deck-reading.ts:275`: `priceEffect` reads an `unless` through `effect ?? then`; an `unless` has `otherwise`. It prices at
  0 without being marked as unpriced.

**Tests.** `bot-optional-choices.test.ts`, `sacrifice-worth.test.ts`, `deck-reading.test.ts`. **Size** S. **Sure** of the
reading; a small effect.

## 8. `legalTargets` asks its dear questions before the cheap one (cost)

**Where.** `targeting.ts:754-828` (`isLegalTargetUncached`), offered every player, permanent and stack object for every slot by
`legalTargetsUncached` 1330. Called from eight places in `game.ts`; one cast works its options out at both 26022 and 6716.

**What.** Shroud, hexproof, protection and prohibitions are read before the slot's shape. "Target creature" asks each player
for shroud, hexproof and protection first, each a walk of the whole battlefield (`characteristics.ts:3316`,
`targeting.ts:361`), and "target spell" works out every permanent's keywords and protection. Of 10,494 slots on spells and
activated abilities, only 1,930 can take a player and 579 anything on the stack.

**Fix and risk.** Test the shape first: every check only ever says no, so the answer is the same. Then read those two through
`staticsBearing` (`characteristics.ts:7145`), made for this and used only by `game.ts` and `prohibitions.ts`. Tests: any with
targets; `player-protection-from-color.test.ts` for the second half.

**Size** S. **Sure** of the order; the gain is unmeasured (`bot:anatomy` would show it).

## 9. Small exact copies, and one dead function

- `HARMFUL_COUNTERS`: `effect-worth.ts:75` and `target-polarity.ts:135`, which the first file already imports from.
- `manaMade`: `target-polarity.ts:2157`, `bot/enough-x.ts:58`.
- "Does this counter a spell": `effect-worth.ts:1406` `countersASpell`, `bot/features.ts:1043` `counters`.
- `bot/eval-bot.ts:1171` `findsToHand` is `bot/hand-worth.ts:216` `tutorOf` compared with null.
- "The effect of the face offered" is written out in `target-polarity.ts` 2413, 2442, 2497 and `bot/enough-x.ts:96`. Finding 1
  needs it too.
- **Dead:** `abilityLifeCostText`, `abilities.ts:307`. `git grep` finds only its definition. The other ~100 exports of this
  area that no other file imports are all used in their own.

**Size** S. **Sure.**

## Do the walkers cover the same kinds?

No, and only one can't fall behind: `target-polarity`'s `RULES` is a total table, so a new kind fails the build. The rest:

| Reader | Looks inside |
|---|---|
| `untargetedWorth` | most wrappers; not `unless`, `each-player-may`, `for-each-player`, `about-player`, `choose-opponent`, `choose-permanents`, `repeat` (read as 0, "unknown", as its doc says) |
| `sweepsOf`, `refills` | sequence, may, conditional, modal, choose-creature-type |
| `cardFlowGain` | sequence, conditional, may, choose-permanents, step-delayed |
| `combatOnly`, `removedSlots`, `keywordsForSource`, `onlyGuardsPlayerThisTurn`, `destroysAllCreatures` | sequence only |
| `slotDamage`, `forcedLibraryLoss` | everything, summed (finding 2) |
| `mostPerFiring` and its family | everything, the most of any branch |
| `bearsOnCombat`, `wipes`, `removes`, about 25 more | everything, "is this kind anywhere" |

The gaps that change an answer are the findings above. The wipe lists are in `bots-rest.md` 2 and `scripts.md` 2; I found the
same, and one more for the list: `destroysAllCreatures`, `bot/eval-bot.ts:1254`.

## Looked at and left

`mayBeDone` knows about 20 actions; of the 128 "you may X. If you do, Y" whose X it doesn't, 103 guard themselves on the card
and the other 25 are right as they are. No effect kind is dead. `NESTED_EFFECT_KEYS` (`effects.ts:21709`) lacks some 20 keys,
and no card shows it. `controllerControlsCount` (`filter.ts:4152`) counts objects where its siblings count tokens; one card,
Sheltering Prayers, and land tokens hardly ever stack.

**Read closely:** `effect-worth.ts`, `target-polarity.ts`, `targeting.ts`, `trigger-order.ts`, `this-way.ts`, `cost-acts.ts`,
`bears-on-combat.ts`, `matchesFilter`, the tree walkers in `controller.ts`, `bot/` and `deck-reading.ts`, and the parts of
`game.ts` named above. **Skimmed:** the type docs and the big apply switch in `effects.ts`, `abilities.ts`' types, most of
`target.ts` and `trigger-events.ts`, `target-count.ts`, `delayed-at.ts`.
