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

## 6. POSSIBLE BUG (bots): `doubleEntryTriggers` is left with one card, and the bots read only its successor

- **Case:** the bots' deck reading and entrance table don't see Starfield Vocalist as a doubler, though Family Matters
  (Upgraded) plays it (`sample-decks.ts:2130`; another deck at 2556). `deck-reading.ts` also misses Gandalf the White.
  A look-ahead that plays the entry out does see the doubling; only these two readings, which order what is tried, don't.
- **Where:** the field: `define.ts:5046`, `entryTriggerDoublers` 23982, called at 41978, `AUTHORING.md:8079`. The bots:
  `bot/entrance-table.ts:52` and `deck-reading.ts:585-589` read only `doubleTriggers`; the second tests
  `dt.cause === "enters"`, which a list (`["enters", "leaves"]`, Gandalf) fails, where the first flattens it.
- **Same / differs:** `doubleTriggers: { cause: "enters" }` does the same and more. Panharmonicon's file says it moved
  for that reason; Yarok, Elesh Norn, Naban, Ancient Greenwarden and Traveling Chocobo use it too. I found the cards by
  Oracle text and opened each one's file; Starfield Vocalist is the only user.
- **Gain / risk:** move that card, delete the field and `entryTriggerDoublers` (one walk fewer, finding 3), and flatten
  the cause in `deck-reading.ts`. Bot values shift for decks with those two cards.
- **Tests:** `entry-trigger-doubling` (keeps its cases), `deck-reading`.
- **Size S. Sure.**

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
