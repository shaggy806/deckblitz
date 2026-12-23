# game-3: `engine/src/game.ts` 43401-65100

All by reading; nothing was built or run. A `POSSIBLE BUG` is a case worked out from the code, not a failing test. Line
numbers are `engine/src/game.ts` at `dea78bb3f` unless another file is named. Findings 1-6 are possible bugs, 7 is latent,
8 is dead code.

## 2. POSSIBLE BUG (three cases): "put these cards onto the battlefield" is written eleven times, and three ask the wrong player, or nobody

Each copy must ask the "as this enters" choices (`askEnterChoice` 20663) of the player it enters under, before anything
moves (rules 110.2a, 614.12a; "every way onto the battlefield does this", its own comment).

- **a. The player who picked the card is asked** (`finishZoneChoice` 15008, asks at 15017 and 15032). Drana, the Last
  Bloodchief: the defending player picks Clone in your graveyard, and then *they* choose what your Clone copies. The
  counter is put by them too (`enterWithCounters(…, player)`, end of `moveChosenFromZone` 15428; rule 122.6a says the
  permanent's controller), so your Vorinclex halves it to none instead of doubling it. Scrounge with Sculpting Steel,
  and Yavimaya Dryad giving another player Murmuring Bosk, ask the wrong player the same way. The prompt code beside it
  (54935) already works out `entersUnder` for this very pair of cards.
- **b. The effect's controller is asked, though it returns under its owner** (`putArrivedOntoBattlefield` 49727, ask at
  49749). Rinoa, Angel Wing: an opponent's Clone you controlled dies attacking, and you choose what it copies for them.
- **c. Nobody is asked** (`finishPiles` 50736, move at 50796). Death or Glory, Boneyard Parley: a Clone in the returned
  pile enters as a 0/0 and dies; a "choose a creature type as it enters" creature gets none.
- **Right copies:** `returnExiledCards` 38806, `returnExiledBySource` 49573, 49764, `putOntoBattlefieldTogether` 52915,
  `placeFound` 61973, `putOntoBattlefieldByEffect` 68514, `completeFlickerReturn` 70103, `returnFromGraveyardByEffect`
  73475, `enterHeldEntries` 74194, `enterRestartHeld` 79362.
- **Gain / risk:** a and b are one argument each (`enterUnder ?? owner`). c needs `finishPiles` able to stop and run
  again, as `returnExiledBySource` does. `enterHeldEntry` 74250 already takes who it enters under, tapped, counters and
  types, so it is the one the others could share; I would only fix the three now.
- **Tests:** `opponent-chooses-from-set` (Drana, Scrounge), `put-arrived-all`, `separate-exiled-piles`. None uses a card
  that asks something as it enters.
- **Size:** a and b S, c M. **Sure.**

## 3. POSSIBLE BUG: cascade counts X as 0

- **Case:** Imoti, Celebrant of Bounty gives spells of mana value 6 or more cascade. Hydroid Krasis for X = 6 is mana
  value 8 and does get it, but cascades for a card of mana value under 2. Same for any X spell under Maelstrom Nexus,
  Yidris, Zhulodok or Abaddon. Rules 202.3e, 702.85a.
- **Where:** `cascade` 61821 reads the printed cost by hand (`manaValue` in `mana.ts:657` takes X as 0). The free-cast
  limit is the same number (`effects.ts:26533`). Everything else asks `manaValueOfTarget(…, "stack")` 74465, which adds
  X, and still answers once the spell has left the stack (`lastStackManaValue`).
- **Fix:** that call at 61821. The hand reads at 61831 and 61898 are of cards off the stack, where X is 0: right today.
- **Tests:** `cascade-commanders`, `cascade-storm`, `cascade-split-audit`, `cast-spell-with-cascade`; none has an X spell.
- **Size S. Very sure.**

## 4. POSSIBLE BUG: four facts about an ability's source are read off the new object after a blink

- **Case:** Wolfbriar Elemental kicked three times; Cloudshift on it with its enters trigger on the stack. No Wolves are
  made instead of three. Venerated Loxodon removed in response: no counters on the creatures that convoked it.
- **Where:** `sourceTimesKicked` 53253 and `timesMutated` 53765 answer from the permanent there now before looking back;
  `phyrexianPaidWithLife` 48890 and `convokersOf` 56790 (read at 47207, 48889, 48906) never look back.
- **Same / differs:** their neighbours ask `departedSource()` 46842 first, which knows which object the ability came from
  (46848, 46958, 47717, 47800, 50568, 53218 and more). Rules 400.7, 608.2h.
- **Gain / risk:** ask it first here too. The last two also need a field in `LastKnownInfo` (it has
  `enteredTimesKicked` and `timesMutated`, not these). Keep 53253's branch for a spell still on the stack.
- **Tests:** `set-wwk-batch-1` (Wolfbriar), `set-grn-batch-1B` (Loxodon), `set-mom-batch-2`; none responds to the trigger.
- **Size S. Sure.**

## 5. POSSIBLE BUG (two cases): "can they pay by sacrificing?" has its own rules in two places

- **a. Counts objects, not tokens.** Phyrexian Soulgorger with three age counters and ten tokens made at once: two
  objects, so paying isn't offered and it is sacrificed. Where: `optionModes` 56305, `whyCannotPayAlso` 58264,
  `alsoCostCap` 58335. Right: 48176 and 72218 (`permanentCount`), 72998, and the return-to-hand lines in the same
  functions (58271, 58340).
- **b. Offers what can't be done.** Curse Artifact on Assault Suit: "sacrifice that artifact" is offered (56264 checks
  zone and controller only), `sacrificeTarget` 49084 then refuses, and the 2 damage is skipped for free. Enchanter's Bane
  has the same option. Right: `eligibleSacrifices` 68076 asks `canBeSacrificed` 72760.
- **Gain / risk:** wrap the three counts in `permanentCount`, and add `canBeSacrificed` to 56264. Little to go wrong.
- **Tests:** `token-stack-counts`, `sacrifice-from-stack`, and the cumulative upkeep tests.
- **Size S. Sure.**

## 6. POSSIBLE BUG: "for as long as you control this" starts for the wrong permanent

- **Case:** Lightning, Security Sergeant deals combat damage, and is blinked with the trigger on the stack. You may still
  play the exiled card for as long as you control the *new* Lightning. That duration never begins (rules 400.7, 611.2b).
- **Where:** `permissionWindow` 56974 and `cardPermissionFrom` 56925 take the source's stint as it is now. So do
  `endUntilNextExile` 57026, `addDamageRule`'s `"while-source"` 54166 and `chooseValue`'s `remember` 49345.
- **Same / differs:** `lastingHere` 46878, `untilSourceLeft` 46874, `rememberChosenPlayer` 48780 and
  `rememberChosenPermanent` 48769 compare the stint the ability came from (`refs.source`) and begin nothing if it differs.
- **Gain / risk:** hand that stint down, as `linkStint` already is. An ability without one must keep today's reading.
- **Tests:** the play-permission tests; none blinks the source in response.
- **Size S-M. Fairly sure:** the first two followed through with the card; the other three read, with no card tried.

## 7. Latent: mass effects differ in whether their filter knows its source

- **Same / differs:** `tapAll` 53460, `goadMatching` 51337 and the ones at 48938, 50007 and 67728 pass the source.
  `untapAll` 53451, `phaseOut` 53523, `regenerateAll` 48716, `switchPt` 50423, `grantToxic` 50450, `grantProtection`
  50486, `addCounterAll` 51795, `grantStatic` 52020, `becomeAll` 53580, `modifyPtAll` 63546, `doublePtAll` 63574,
  `grantKeywordAll` 63681 and `exileAll` 67656 don't.
- **What it does:** a filter that reads the source's choice (`ofChosenType`, `ofChosenColor`, `chosenName`,
  `controlledBy: "chosen-player"`) matches nothing. "Tap all creatures of the chosen type" works; "untap all" does
  nothing, silently. `bindDynamicCompares` (`effects.ts:21957`) settles most other source clauses first.
- **I found no card that hits it.** Its worth is to the next author. Size S, mechanical. Sure of the code.

## 8. Dead code: four members of the resolution context that nothing reads

- `attachedOwner`: `effects.ts:15769`, `game.ts:47728`, and a stub at `shares-type-with-reference.test.ts:223`.
- `powerAmong`: `effects.ts:15065`, `game.ts:48096`. Object sets took over from it.
- `newPermissionGroup`, the context's own: `effects.ts:15902`, `game.ts:49928`. The private method of that name (57853)
  stays: 57863 and 57864 call it.
- `resolutionCount`, the context's own: `effects.ts:17709`, `game.ts:47663`. The code reads the function's parameter
  instead (47429, 53798), and a parked resolution keeps its own (`state.ts:6802`).
- **Proof:** `git grep -a` over engine, client, server, protocol and scripts finds no other line. It left out the card
  pool, as the brief says, so a hand-written `resolve` there could still call one: let the type check say.
- **Size S. Sure**, but for the pool. Others may hide behind a name some other object also uses.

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
