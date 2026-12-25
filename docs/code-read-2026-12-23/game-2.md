# game-2: `engine/src/game.ts` 21701-43400

All by reading; nothing was run. A `POSSIBLE BUG` is a case worked out from the code, not a failing test. Line
numbers are `engine/src/game.ts` at `dea78bb3f` unless another file is named.

**The question asked: could one pass an event answer for all the doublers and suppressors? Yes, and that pass is
already made.** The first thing the scan does on every event is `triggeredGrantSources` (41368), which through
`sourcesOfEither` (30509, 71715) builds `staticsBearing`'s index of static field -> permanents
(`characteristics.ts:7145`). The doublers then walk the battlefield again for each fired trigger. Finding 3.

## 3. Cost: each fired trigger walks the battlefield two to five times

**Mostly done 2026-12-23**: the four walks a fired trigger made are index lookups now (`staticsBearing`). Left:
`abilityTriggersWatched` works out every permanent's `effectiveTriggered` without the `grantors` argument made for that
loop, whenever a trigger is multiplied; and the "doubler that left in the same event" loop is written out twice.

## Looked at and left

- The auto-payer's and the by-hand mana paths repeat each other a good deal, but every difference I followed is
  deliberate and commented.
- The direct `pendingTriggers.push` sites beside `queueOwnTrigger` are delayed or reflexive, which 603.2d leaves
  undoubled, or are madness and miracle, already recorded.
- Dead code: only the `grantors` argument in finding 3. A dozen other loops for one static field could use `bearing`,
  but none is on a hot path.

**Read closely:** 21701-22000, 22430-22612, 23540-24000, 25050-26172, 28281-29110, 30490-30820, 32189-32915, 33873-34235,
35217-35960, 36840-37305, 39885-40160, 40787-43454, and outside the area `emit`, `withDamageBatch`, the delayed watchers
and `staticsBearing`. **Skimmed by method list and by searching:** the rest of casting (24000-25050, 26172-28281,
29110-30100), the cost payments (34237-35200), priority and shortcuts, spell resolution (38200-39885).

**One slip against the brief:** early on I ran a `git grep` over `engine/src/cards/pool`. It ran a little over two
minutes, until about 09:11, before I stopped it, so a bot game timed by the clock in that window may have been slowed.
