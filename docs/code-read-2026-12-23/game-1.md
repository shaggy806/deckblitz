# game-1: `engine/src/game.ts`, lines 1 to 21700

Line numbers are `game.ts`'s unless a file is named. Nothing was run: every case is read off the code, and every card
named is in the pool.

## 5. A static ability gained after a permanent lost its abilities does nothing in 29 scans. POSSIBLE BUG

`staticsOfSource` returns a permanent's own statics and those granted it. `grantedStatics` already leaves out a grant older
than the loss (rule 613.7). But 29 scans say `if (hasLostAbilities(…)) continue;` first, which throws the newer grants away
too. `damageSteps`, `ownExileReplacements`, `hasOwnStatic`, `enlistInstances` and `counterCapOf` each get it right by hand.

- **Bewitching Leechcraft** on a creature Oko made an Elk: it should stay tapped, and untaps every turn (14129).
- **Nog, Ambitious Cadet**: Merfolk Trickster takes his abilities in response to his {3}. He still gains "you may play an
  additional land" and "you may play lands from your graveyard", and neither works that turn (19455, 57606).

**Where, in my area:** 14129, 16451, 16986, 17273, 17350, 19455. **Beyond:** 23439, 23657, 23693, 23709, 23756, 32162, 55847,
55872, 57606, 59417, 59537, 66809, 77761, 77861, 79429, 80259, 80664, 80789, 81288, 81354, 81452, 82400, 84194, and a
thirtieth inline in `counterReplacementStepList` (82570 on). Same in `max-hand-size.ts:79` and `combat/tax.ts:133`.
**Right today:** 14290, 14315, 16832, 74837, 82826.

**Fix:** let `staticsOfSource` (71741) leave out the own statics once lost, and drop the check from its callers. The five that
do it by hand can then call it too.

**Risk:** `rollShiftOptions` and `rollRerollOption` key a once-each-turn use on the ability's place in the list, so places must
stay put (`damageSteps` counts on from the own ones for that reason). Tests: `static-lose-all-abilities`,
`lose-all-except-mana`, `left-game-statics`, `untap-step-replacement`. Size M, mostly deleting. Sure.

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
