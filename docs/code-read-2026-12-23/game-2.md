# game-2: `engine/src/game.ts` 21701-43400

All by reading; nothing was run. A `POSSIBLE BUG` is a case worked out from the code, not a failing test. Line
numbers are `engine/src/game.ts` at `dea78bb3f` unless another file is named.

**The question asked: could one pass an event answer for all the doublers and suppressors? Yes, and that pass is
already made.** The first thing the scan does on every event is `triggeredGrantSources` (41368), which through
`sourcesOfEither` (30509, 71715) builds `staticsBearing`'s index of static field -> permanents
(`characteristics.ts:7145`). The doublers then walk the battlefield again for each fired trigger. Finding 3.

## 2. POSSIBLE BUG: a delayed "whenever that creature deals damage" fires once per thing hit

- **Case:** Tamiyo, Field Researcher's +1 on a creature that is then blocked by two: it deals combat damage to both at
  once and the engine draws two cards. It is one event (603.2c), so one card. Kicked Vigorous Charge on a blocked
  trampler gains the life in two triggers, so "whenever you gain life" sees two; Spiritualize and Paladin of Prahv's
  forecast the same.
- **Where:** printed: 42276-42297 with `dealsDamageOncePerEvent` (2480), settled at 76850. Delayed:
  `fireWheneverWatchers` has arms for `deals-damage-batch` (41190) and `dealt-damage` (41205), none for this, so each
  event falls through to the push at 41230.
- **Same / differs:** the printed copy was fixed on 2026-10-25 (`e25db3585`) and is pinned by "Armadillo Cloak: a
  trampler blocked ... one trigger, the total" in `engine-gaps-2026-10-25.test.ts`. The delayed copy wasn't.
- **Gain / risk:** the same arm as 41205's, into `damageBatch.dealsDamage`, whose `ability` has to allow `null` as
  `dealtDamage`'s does. A `once` watch must be used up by the whole event (`onceUsed`, as 41216 does).
- **More of the same:** the tail of `detectTriggersUncached` (42040-42355) has 17 "once per card / player / event" arms
  and `fireWheneverWatchers` four of them. Searching Oracle text I found no printed card that reaches the other missing
  ones, so I'd add this arm, not merge the two.
- **Size S. Sure.**

## 3. Cost: each fired trigger walks the battlefield two to five times

**Mostly done 2026-12-23**: the four walks a fired trigger made are index lookups now (`staticsBearing`). Left:
`abilityTriggersWatched` works out every permanent's `effectiveTriggered` without the `grantors` argument made for that
loop, whenever a trigger is multiplied; and the "doubler that left in the same event" loop is written out twice.

## 4. POSSIBLE BUG: a permanent's triggered mana ability is never doubled

- **Case:** Kinnan, Bonder Prodigy (a legendary creature: "Whenever you tap a nonland permanent for mana, add one mana
  of any type that permanent produced") with Annie Joins Up ("If a triggered ability of a legendary creature you control
  triggers, that ability triggers an additional time"). Sol Ring should make four; the engine makes three. Vorinclex,
  Voice of Hunger the same; Fractured Realm does it to Mirari's Wake or Crypt Ghast.
- **Where:** `tappedForManaExtras` (37099) repeats a **plane's** holder for each `planeTriggersAgain` (37116, added
  2026-12-22 by `4a5638850`) and asks nothing for a permanent. The scan returns before its doublers for these abilities
  (41639-41641).
- **Rule:** 603.2d speaks of "a triggered ability", and 605.1b calls these triggered abilities. Not listed in
  `docs/engine-gaps.md`. (603.2d does exclude delayed ones, so High Tide is right as it is.)
- **Gain / risk:** repeat a permanent's holder by `sourceTriggerDoublers` + `triggerDoublersAnywhere`, in the same memo
  as the planes'. Every mana source asks here, so do finding 3 first. Both the auto-payer (35582) and activation by hand
  (34175, 36922) read this one list, so they stay in step.
- **Tests:** `mana-features` (Kinnan), `triggered-mana-riders`, `turn-scoped-mana-trigger`, `chosen-type-reads`
  (Roaming Throne).
- **Size S after 3. Sure** of the code, fairly sure of the ruling: I had the rules text, no card ruling.

## 5. POSSIBLE BUG: "one or more ... enter" is judged by the permanent announced first

- **Case, doubling:** Gandalf the White ("a legendary permanent or an artifact entering ... triggers an additional
  time") with Marneus Calgar ("Whenever one or more tokens you control enter, draw a card"). Vault 101: Birthday Party
  makes a Human Soldier and a Food at once. The Human is announced first, the ability fires undoubled, and the Food is
  then skipped as already fired: one card. Were the Food first, two.
- **Case, counting:** Torpor Orb with Woodland Champion ("put that many +1/+1 counters") and the same two tokens: the
  Human is barred, the Food fires it, and "that many" is still two.
- **Where:** 23595 (`"enters"` is `[event.object]`), 23984, 41718; the count at 40808 through `enterBatchMatching`
  (43328); skipped by `enterBatchAlreadyFired` (43305, 41653).
- **Same / differs:** deaths have the same three questions and answer from the whole batch: `causeTriggerDoublers` is
  handed `diedBatchMatching` (41982) and `withoutBarredDeaths` takes barred deaths out "so what it counts is right too"
  (23937). An attack declaration likewise takes "any attacker of the filter's kind".
- **Gain / risk:** read the batch's matching entries (`enterBatchEvents`) for the cause and the count, less the barred.
- **Tests:** `enters-batch`, `keyword-values` (Gandalf), `top10000-batch-37`.
- **Size S-M. Sure** of the doubling; the counting follows the engine's own reading for deaths, not a ruling I have.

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

## 7. POSSIBLE BUG: `canDispatch` prices two kinds of action wrong

- **Case, X:** three Swamps, two tapped with {B}{B} floating, Crypt Rats at X = 2. `sparesPool` says the untapped Swamp
  pays alone, because the check prices X at 0; dispatched with `sparePool`, the action throws "cannot pay" where it
  should be paid as usual (36075-36077 say so). A bot loses one of its four `SPARED_TRIES` to it (`turn-plan.ts:545`).
- **Case, targets:** Ureni's Rebuff harmonized by tapping a creature with power 4, aimed at an opponent's Icefall Regent
  ("cost {2} more"), with exactly {1}{U}: `canDispatch` says legal and the cast throws.
- **Where:** 32485 passes X = 0, while the two branches beside it use `x ?? ability.minX ?? 0` (32464 and 32479). The
  self-calls in `whyCannotCastSpell` at 25097, 25129 and 25284 restate 20 arguments and leave out the last, `targets`;
  the other five pass it. Only the harmonize one (25284) can matter: a prototype or face-down spell has no targets.
- **Gain / risk:** two one-line fixes. `castSpell` and `activateAbility` price it right themselves, so nothing illegal
  gets played today; only the answer given beforehand is wrong. Callers that pass no X are unchanged but for `minX`.
- **Tests:** `spare-pool` (add an X), `harmonize`.
- **Size S. Sure.**

## 8. Cost: lands that read "could produce" ask again down every path

- **Where:** `couldProduce` 40035, `manaOneOf` 39909, `manaListTypes` 39981-39984.
- **What:** only the question from the top is kept (39923). Below it each land that reads others (Exotic Orchard,
  Reflecting Pool) is worked out again for every order they can be visited in. Counted with a small standalone script:
  15 nested asks for one Orchard when each of four players has one, 255 when each has a Reflecting Pool too. Each ask
  walks the battlefield, and each land in it has its abilities listed and `JSON.stringify`d (40047) before its own memo
  is looked at.
- **Gain / risk:** keep `readsLands` per ability in a `WeakMap`, as `readsActivationCount` does (S, no change in
  answers). Working the reading lands out together to a fixed point removes the rest (M), and must keep "two Reflecting
  Pools alone produce nothing" and the colorless rule.
- **Tests:** `could-produce-filter`, `land-mana-change`, `mana-features`, `mana-color-choice`.
- **Size S for the first half. Fairly sure** it is worth doing; I have no timing, so profile a four-Orchard board first.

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
