# game-3: `engine/src/game.ts` 43401-65100

All by reading; nothing was built or run. A `POSSIBLE BUG` is a case worked out from the code, not a failing test. Line
numbers are `engine/src/game.ts` at `dea78bb3f` unless another file is named. Findings 1-6 are possible bugs, 7 is latent,
8 is dead code.

## 7. Latent: mass effects differ in whether their filter knows its source

- **Same / differs:** `tapAll` 53460, `goadMatching` 51337 and the ones at 48938, 50007 and 67728 pass the source.
  `untapAll` 53451, `phaseOut` 53523, `regenerateAll` 48716, `switchPt` 50423, `grantToxic` 50450, `grantProtection`
  50486, `addCounterAll` 51795, `grantStatic` 52020, `becomeAll` 53580, `modifyPtAll` 63546, `doublePtAll` 63574,
  `grantKeywordAll` 63681 and `exileAll` 67656 don't.
- **What it does:** a filter that reads the source's choice (`ofChosenType`, `ofChosenColor`, `chosenName`,
  `controlledBy: "chosen-player"`) matches nothing. "Tap all creatures of the chosen type" works; "untap all" does
  nothing, silently. `bindDynamicCompares` (`effects.ts:21957`) settles most other source clauses first.
- **I found no card that hits it.** Its worth is to the next author. Size S, mechanical. Sure of the code.

## Smaller, not written up

- **Scans:** six more of `slow.md` 9's kind, not in its list: `createdTokenHasRiot` 59286 (two walks for every token
  effect), `exploreReplacements` 64459, `proliferateTimes` 64425, `additionalSpellCopies` 60813, `stationsByToughness`
  58667, `additionalVotes` 56744. The doublers are `game-2.md` 3 and `slow.md` 1.
- `retargetedAbility` 61291 leaves out `activated`, which 40336 and 61465 pass. Only Peace Talks reads it, and I couldn't
  build a reachable case.
- `doublePtAll` 63574 reads each creature after changing the ones before it; `modifyPtAll` 63546 reads all first.
- "The cards exiled with this" is written eight times with different fallbacks (47192, 49588, 50322, 52615, 39998,
  `object-sets.ts:287`, `filter.ts:2840`; helper `linkedToStint` 57492). No card found where the answers differ.
- Private-method parameters no call passes: none in my range (`effectiveTriggered`'s `grantors`, 30626, is in `game-2.md`).

**Read closely:** nearly all the code in 43401-65100, and both sides of each pair above. **Skimmed:** the long comments
there, and the rest of `game.ts`, `effects.ts` and `characteristics.ts`, read only where a copy led. Cards were opened
one at a time, so "no card found" means among those and the tests, not the whole pool.
