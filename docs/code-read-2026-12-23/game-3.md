# game-3: `engine/src/game.ts` 43401-65100

All by reading; nothing was built or run. A `POSSIBLE BUG` is a case worked out from the code, not a failing test. Line
numbers are `engine/src/game.ts` at `dea78bb3f` unless another file is named. Findings 1-6 are possible bugs, 7 is latent,
8 is dead code.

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
