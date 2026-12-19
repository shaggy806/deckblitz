# When the bots spend removal: a review

Status: **review, 2026-12-19; nothing here is built.** Asked by the user after the day's
early-removal fix ("the bots still seem a little proactive with it"). It says what decides a
removal today, what the bots do with it over 100 games, why that reads as eager, and what would
change it, in the order worth trying. `docs/plans/bot-next-steps.md` step 7 is the earlier work on
*which* permanent a removal takes; this is about *whether* it is fired at all.

## What decides it today

A removal spell is a card in hand, and to the evaluation a card in hand is an average card (`hand`,
2 points), so any use that takes more than that from an opponent beats holding it. Everything that
holds one back is a rule laid over that:

- **The early reserve** (`earlyRemoval`, 7 points a card, `bot/features.ts`): whole through a
  player's own third turn, gone by the sixth. Only for an instant or sorcery that can kill a
  creature (`isRemoval`). "Destroy target permanent" (Assassin's Trophy, Beast Within, Vindicate,
  Anguished Unmaking) is not one, and has no reserve.
- **A floor under the target** (`removesTooLittle` in `controller.ts`, asked by v2 of every
  candidate): the spell is not offered at an opponent's creature worth less than `REMOVAL_FLOOR`,
  6, on `targetValue`'s scale: 1.5 a point of power, 1 of toughness, half its mana value, 1 a
  keyword, 5 more for a commander. A Grizzly Bears is 6, a 3/3 for three 9, a 4/4 for five 12, a
  Serra Angel 14.5. v2 adds 6 for each point of `engineScore`.
- **An instant waits for a vanilla creature to attack** (`INSTANT_REMOVAL_FLOOR`, 15): only for a
  creature with no ability but keywords, and only while an opponent holds cards.
- **Never held** from a commander, from a creature attacking the caster, at 10 life or less, or
  when the card would be discarded. A noncreature target has no floor: the search decides.
- **Acceleration is fair game early**: a creature with a mana ability is past the floor until
  round 6 (`EARLY_MANA_ROUNDS`), and the evaluation counts a mana permanent extra in the first
  rounds (`earlyMana`, 6, the user's ask of 2026-10-04: "kill acceleration early, not later").
- **What the kill is worth**: the whole of what the target was worth to its controller
  (`scoreOutcome`'s `hit`), whoever is ahead.

Nothing prices what the card could have done later. A rollout ends as the next turn begins, so the
threat that arrives in two turns is in none of them (`docs/bot-methods.md`, "The bill, or the
reward, lies past the end of the rollout").

## What the bots do with it

`npm run bot:removals -w engine` (new: every removal a seat aims at an opponent's permanent, with
when, what it was worth, what else was there, and the best thing an opponent put down in the two
rounds after). 100 games on the day's build, 25 each on the starter, upgraded, strong and Bracket 1
pools, every seat v2 on the work clock: 558 removals, 292 of them instants and sorceries, 0.73 a
seat a game.

- **It is spent early.** By the caster's own turn: 17% in turns 1-3, 45% in turns 4-6, 29% in
  turns 7-9, 9% after. Three in five removal spells are gone by the caster's sixth turn.
- **It is spent as soon as there is one.** At 93% of them it was the only removal the caster held.
  Seats end the game with 0.09 removal spells in hand.
- **Instants are cast as sorceries.** Of 249 instants, 173 (69%) were cast in the caster's own main
  phase with nothing on the stack, 51 on another player's turn, 27 in response to something. One
  was aimed at a creature attacking the caster.
- **What it hits:** a commander 34%, another creature card 47%, an artifact 11%, an enchantment 5%,
  a token 3%.
- **A third of the creatures are small.** Of 147 that weren't commanders, 13% were worth under 6
  and 23% from 6 to 9: 36% under a vanilla 3/3 for three. The quartiles are 7.5, 12 and 17.5.
- **Something better was already there** at 45% of them (worth at least 4 more), a commander in
  three of five of those.
- **And something better came next.** Within two rounds an opponent put down something worth at
  least 8 more, with the caster holding no removal for it, after 43% of them: 72% where the target
  was worth under 9, 50% from 9 to 12, 20% at 12 and over. The break is at about 12.
- **Turns 1-3 are acceleration and commanders.** 51 spells: Sol Ring 4, Llanowar Elves 4, Fellwar
  Stone 2, a Talisman 2, Dragon's Hoard, Fyndhorn Elves, Springleaf Drum, eight commanders. Swords to
  Plowshares went out 10 times in those turns and Path to Exile 6.
- **By pool:** starter 0.95 a seat and 51% by the sixth turn; upgraded 0.73 and 74%; strong 0.48
  and 73%; Bracket 1 0.76 and 58%. The share of small targets and of the "something better came"
  cases is about the same in each.

Examples from the log: Swords to Plowshares at a Birds of Paradise on a Zur seat's second turn;
Swords at Llanowar Elves on a first turn; Infernal Grasp at Llanowar Elves with Gigantosaurus two
rounds away; Bitter Triumph at Llanowar Elves with a Regal Imperiosaur across the table; Swords at
Legion Warboss with Krenko, Mob Boss in play; Assassin's Trophy at a 2/2 Markov Baron with a
Youthful Valkyrie worth more than twice as much in play.

Not measured: whether the removal held would have been used well. "Something better came down"
happens in most Commander rounds, and a bot that holds a card can still misuse it. The figure
says what the early cast gave up, not what holding would have won.

## Why it reads as eager

1. **The floor is a Grizzly Bears.** Almost every creature clears 6, so the floor only stops
   1/1 tokens and walls. The measured break in "something better came" is at 12.
2. **Acceleration is past the floor for five rounds**, and counted extra, so one-mana creatures
   draw the best removal in the deck. This is a rule the user asked for; in a four-player game the
   card it spends is usually the one wanted for something later.
3. **An instant has no reason to wait** unless the target is vanilla. Cast in the caster's own main
   phase it does nothing an end-of-turn cast would not, and gives up the chance to answer an
   attack or a spell.
4. **A commander is never held from**, and has 5 more on the scale. A third of all removal goes at
   commanders, two thirds of it in the caster's first six turns, and they come back for two more
   mana (step 7 judged aiming at them: 2 better, 4 worse of 12).
5. **"Destroy target permanent" has no reserve and no floor**, so the most flexible removal is
   the least protected: it goes at Sol Ring and Fellwar Stone in the first turns.
6. **Nothing holds the last one.** A seat with one removal spell spends it on the best target it
   is allowed, where a player keeps it for the first thing that has to die.

## What would change it, in order

Each is small and separate, and each is judged the same way (below). None is a new idea about
which card to aim at; step 7's findings stand.

1. **Raise the floor for a creature to 12** (`REMOVAL_FLOOR`), engines still counted through
   `rankValue`. A third of the creature targets fall under it, the ones where something better
   followed seven times in ten. The exemptions stay: attacking the caster, 10 life or less, about
   to be discarded.
2. **An instant waits unless the target is worth it**: apply the instant's floor (15) to every
   creature that isn't attacking the caster, not only to vanilla ones, so an instant kept for a
   2/3 with an ability is still in hand when something attacks. An engine passes by its score.
3. **A commander is held from like any creature unless it is an engine or is attacking the
   caster.** It keeps its 5 on the scale, so most still clear the floor; the fresh two-mana one
   doesn't.
4. **Acceleration: stop exempting a mana creature from the floor, and leave Sol Ring to the
   search.** This reverses the 2026-10-04 ask, so it is the user's call. A middle course: keep it
   for a deck's own turns 1-2 only, and only with a second removal spell in hand.
5. **Give "destroy target permanent" the early reserve** (`answersAPermanent` beside `isRemoval`).
6. **Hold the last one for more**: with one removal spell in hand, a floor a step higher (15)
   than with two. Not before the first three are judged: it overlaps them.

What was tried before and should not come back as it was: a flat reserve for removal in the
evaluation (it still fired at a wall and held Murder from the table's only creature,
`docs/bot-methods.md`), and a premium on commanders as targets (step 7).

## How to judge a change

- `bot:removals` before and after, same pools and seeds: removal spells a seat, the share by the
  sixth turn, the share under 12, "something better came with none in hand", and removal left in
  hand at the end (0.09 now: a rise is the point, a large one is hoarding).
- `bot:judge --kind removal` on several pods: the net in points and life where the builds differ.
  It reads two rounds on, so a held removal's later use is outside it; `--to-end` is the reading
  that sees it, at a few hours a run.
- The gate: "kills a Craw Wurm ramped out on turn two" and "kills an early Llanowar Elves" pin the
  eager side (the second goes with change 4), "holds Swords to Plowshares for more than a wall"
  and the two of 2026-12-19 the careful one.
