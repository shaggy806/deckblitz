# game-4: `engine/src/game.ts`, line 65101 to the end

Line numbers are `game.ts`'s unless a file is named. Nothing was run: every `POSSIBLE BUG` is a case worked out from the
code, not a failing test. Every card named is in the pool. Seven findings, all possible bugs; four more I found are
already in other reports (last section).

## 1. A player who leaves the game takes their permanents away by a second path, and it forgets three things. POSSIBLE BUG

**Fixed 2026-12-23** (`leaveGame` ends its while-source effects and returns what was exiled or phased out until it left). Left,
as a clean-up: `exiledBy` can go once its readers use `exiledUntil` (they were 49592, 49620, 38820 and `view.ts:1202`).

## 2. "Can't cause you to sacrifice" and "can't cause you to discard" are each asked in one place out of several. POSSIBLE BUG (three cases)

- **Sacrifice (fixed 2026-12-23, `sacrificeProhibited`):** you cast Living Death or All Is Dust, or use Liliana, Dreadhorde General's −9. An opponent with Sigarda,
  Host of Herons (or Tajuru Preserver, or Tamiyo, Collector of Tales) sacrifices everything. They should keep it all. Only
  "sacrifices N of their choice" (Diabolic Edict) asks.
- **Discard, three or more players:** Burglar Rat ("each opponent discards a card") makes the player with Tamiyo choose
  and discard. With one opponent, or from Mind Rot, they are safe.
- **"Unless they discard":** you control Painful Quandary ("loses 5 life unless they discard a card"), an opponent
  controls Tamiyo and casts a spell. They are offered the discard, which her ruling forbids. If they take it, 73781 then
  refuses it, so they lose neither the card nor the life. "Ward—Discard a card" (Maha, Its Feathers Night) is paid for
  nothing the same way. Under Mogis, God of Slaughter, Sigarda's player may sacrifice to avoid the damage, and shouldn't.

**Where it is asked:** `sacrificeByEffect` 67980, `discardCards` 73781. **Where it isn't:** `sacrificeTarget` 49084,
`sacrificeAll` 49704, `sacrificeAllExcept` 51284; held discards, `holdDiscard` 74024 and `releaseHeldChoices` 74107 (fed
from 14613, 51496, 73744, 74353); `optionModes` 56264, 56279, 56304; `canPayWardCost` 72997, 73016.

**Fix:** the three sacrifices are done; `sacrificeProhibited` is the question to ask, and `discardCards`'s own its like. `discardByEffect` skips the player
before asking, which also saves a pointless question. `optionModes` and `canPayWardCost` don't offer the option; their
callers know whose effect it is and must pass it.

**Risk:** a player's own costs must stay allowed (`costDiscardFor`; "nothing causes a cost the player pays themself").
`canBeSacrificed` is asked for costs too, so don't put the check there. Tests: `prohibitions` (Sigarda against one edict),
`rank-b298B` (Tamiyo against Mind Rot), `separate-piles`, `restrict-scoped`. `game-3.md` 5b is in `optionModes` too. Size S.
Very sure.

## 3. Entering under another player's control is finished by hand in eleven places, and each announces a change of control that never happened. POSSIBLE BUG

`moveObjectUncached` gives an entering permanent to its owner (85507), and the caller then hands it over with
`gainControlByEffect`, which emits `control-changed` (72511). For the two cases it settles itself (Gather Specimens,
Xantcha) it sets the controller first, with the comment "nothing changed hands, so no `control-changed`". That is true of
all the others too.

**Cases:**
- Bob controls Zidane, Tantalus Thief ("whenever an opponent gains control of a permanent from you"). Alice reanimates a
  creature from Bob's graveyard, or plays a land of his from exile. Bob gets a Treasure for a permanent he never had.
- Alice reanimates Bob's Khârn the Betrayer. Bob "loses control" of it and draws two.
- For every such entry the game log also says "Alice gains control of …" (`client/src/format.ts:493`).

**Where:** 15594, 19676, 38598, 49631, 50799, 68559, 68785, 70140, 73601, 74274, 79382. A twelfth, 49754, forgets to do
it: harmless today, since its cards are always the controller's own. Tokens (60410, 60490) are right.

**Fix:** treat `enter.under` as `chosenUnder` is treated (85518 on). `gainControlByEffect` then returns before the event,
and the eleven blocks can go.

**Risk:** 38598 is also the way in for a stolen permanent spell (`keepSpellControl` 38507), and `enteredUnderInstead` must
still win. `game-3.md` 2 is about what most of these same copies ask first, so do the two together. Tests:
`lose-control-trigger` (no entry under another's control in it), `control-change-recipients`,
`enters-under-your-control-instead`. Size S for the bug, M to remove the blocks. Very sure.

## 4. Rakdos Charm's damage is one event per creature. POSSIBLE BUG

"Each creature deals 1 damage to its controller" is dealt in a loop, one creature after another. Its newer sibling, "each …
deals damage", reads who deals what and then deals it as one event, as do `damageAllByEffect` and `fightAtOnce`.

**Cases,** an opponent having three creatures:
- Your Ob Nixilis, Captive Kingpin ("each lose exactly 1 life") triggers three times. They lost 3 at once: never.
- Grievous Wound on them takes half their life three times, not once.
- Your Chandra's Spitfire gets +9/+0, not +3/+0.

**Where:** `creaturesDamageControllersByEffect` 67831-67849, called at 48748 and `effects.ts:23903`; against
`eachDealsDamageByEffect` 67859-67928.

**Fix:** a `to: "its-controller"` on `each-deals-damage`, and drop the older kind (`effects.ts:4527`,
`bot/asks-answer.ts:33`, `target-polarity.ts:445`). Rakdos Charm and Aura Barbs are its only cards.

**Risk:** a token stack must still count once a token; the newer method does that. Tests: `needed-cards-p20`,
`token-stack-counts` (life totals only, so neither sees this), `damage-amount-triggers`. Size S. Very sure.

## 5. "Exile it any time it would leave the stack" is written out eight times, and three leave harmonize out. POSSIBLE BUG

Flashback, harmonize and an aftermath half all say it (rules 702.34a, 702.180a, 702.127a).

**Cases:**
- Remand, Unsubstantiate or Memory Lapse on a harmonized Nature's Rhythm: it goes back to the hand or library. It should
  be exiled.
- Songcrafter Mage gives harmonize to a card with buyback: cast with both, it comes back to your hand every time.

**Where:** all three named at 39460, 39504, 39768, 84418, 84460. **Harmonize missing** at 84481 (to a hand or library),
39663 (`buybackAgainstExileAsked`) and 39799 (`askBottomAfterOrder`).

**Fix:** one small method, `exiledOffStack(object)`, for all eight.

**Risk:** 84460 also covers a card that has reached the battlefield, where aftermath doesn't apply; `aftermathExiles`
checks the zone itself. Tests: `harmonize` (neither case is in it), `return-to-hand-zones`, `aftermath`. Size S. Very sure.

## 6. Who puts a land onto the battlefield is worked out twice, differently. POSSIBLE BUG

Only Land Equilibrium reads it, so this is rare, but it is a few minutes' work. `enterThenRules` 81469 decides whether the
replacement applies; 85305-85306 records who did it, "as `enterThenRules` reads it". The second learned `enter.putBy` on
2026-11-30 and the first didn't.

**Cases:**
- Alice controls Land Equilibrium and casts Show and Tell. Bob, with as many lands, puts one in and sacrifices nothing: the
  engine takes Alice, who cast the spell, for the one putting it.
- A land played from exile that another player owns counts as put there by its owner.

**Fix:** at 81469 say what 85305 says: `enter.played ? (enter.under ?? object.controller) : (enter.putBy ??
resolvingController ?? under)`. This scan (81449) is also the only one of its family that doesn't skip permanents entering at the same moment (81286, 81352, 81652,
82057 do; rule 614.12).

Tests: `land-enters-then-sacrifice`, `player-puts-onto-battlefield`. Size S. Very sure.

## 7. A spell put back on the stack forgets which additional cost was paid. POSSIBLE BUG (one pair of cards)

A spell's choices are listed one by one in three places. `spellSnapshot` 60584 and `copySpellFrom` 60688 have
`costOptionPaid`; `putOnStackAsSpell` 69657-69688 doesn't.

**Case:** Ertai's Meddling on Lethal Throwdown, a modified creature having been sacrificed: when the spell comes back it
draws no card.

**Fix:** one line. The next such field will be missed the same way; a loop over the snapshot's own keys would end that, but
I wouldn't do it for this alone. Tests: `exile-spell-with-delay-counters`. Size S, minutes. Sure.

## Found too, but already in another report

- **Steel Hellkite** (`game-1.md` 2). A smaller fix than reading the journal: `dealtDamage.thisTurn.combatPlayers`
  (`recordDealtDamage` 75836) already holds the same fact. It is cleared each turn (12677) and when the permanent moves
  (84778), and is kept in its last-known information (83546). `filter.ts:4387` shows how to read it.
- **Statics gained after a permanent lost its abilities** (`game-1.md` 5). A commoner case: a commander under Darksteel
  Mutation whose Background (Scion of Halaster) enters afterwards.
- **Scans that could use the index, and the walks in `takeLastKnown`** (`slow.md` 9 and 6). I counted 31 such loops in my
  area and 40 outside it, and have no timing to add.

**Looked at and left:** umbra armor in the lethal-damage check differs from `destroyByEffect` on purpose. No dead code
found: every `GameObject` field is read somewhere, and every optional parameter in my area is passed by someone.

**Read closely:** entering, leaving, destroying, exiling, sacrificing, discarding, control, damage, life, draws, state-based
actions, `moveObjectUncached`, the journal, and the code outside my area that each finding names. **Skimmed:** the
damage-order questions (75071-75620), Planechase, dungeons and emblems (77485-78440), optional graveyard moves
(83021-83290), merged and melded permanents (83754-84075), graveyard and library order (85663-86180).

**Slips against the brief:** three of my searches ran for minutes: a chain of `git blame` on `game.ts` (09:29 to 09:31), a
grep over `.scratch` (a minute, about 09:35) and a `find` over the whole checkout (09:38 to 09:40, stopped). A bot game
timed by the clock then may have been slowed.
