# game-1: `engine/src/game.ts`, lines 1 to 21700

Line numbers are `game.ts`'s unless a file is named. Nothing was run: every case is read off the code, and every card
named is in the pool.

## Smaller, not written up

- Devour's list (20960) offers permanents that can't be sacrificed; `askEnterInstead` (20598) and `eligibleSacrifices` (68076)
  leave them out. Picking one does nothing.
- `choose-creature-type` (49237) parks its `then` with the targets and X only, where `choose-card-name` and `choose-value`
  beside it keep the trigger, zones and last-known refs.
- `manaReach` (24831), `manaCapacityOf` (26502) and `manaCapacity` (35955) are one function three times, and written out
  inline nine times more.

Dead code: none found. Every public method in the area is used somewhere (`git grep -a`), and the type checker catches unused
private ones. I didn't check for optional parameters nobody passes.

**Read closely:** 3830-21720 (long lines cut at about 180 characters), and the code outside the area that each finding names.
**Skimmed:** 830-3830 (types, small helpers, the constructor).
