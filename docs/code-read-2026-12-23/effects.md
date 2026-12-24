# effects: effect kinds, filters, targeting, triggers, and everything that walks an `EffectSpec`

Lines are the working tree's on 2026-12-23, HEAD `dea78bb3f`. Another session has uncommitted changes in `controller.ts`,
`target-polarity.ts` and `bot/eval-bot.ts`, so go by the function names there. Card counts come from plain scripts over `engine/.cache/pool-index.jsonl`. **Nothing was
run**: no build, test or game; every case below is worked out by reading. Where another report has the same thing, I give
only what it lacks.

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
