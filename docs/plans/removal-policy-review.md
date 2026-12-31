# When the bots spend removal: a review

Status: **changes 1 to 4 built and judged, 2026-12-19, and after them an instant's wait for its
moment (the last two sections); 5 and 6 are not built.** Asked by the user after the day's
early-removal fix ("the bots still seem a little proactive with it"). It says what decides a
removal, what the bots did with it over 100 games, why that read as eager, what would change it, in
the order worth trying, and what was built. `docs/plans/bot-next-steps.md` step 7 is the earlier
work on *which* permanent a removal takes; this is about *whether* it is fired at all. The sections
before the last two describe the bots as they were that morning.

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

## What changes 1 to 4 did (built 2026-12-19)

The user's answer to the list above was to build the first four and judge them. They are built as
written (`removesTooLittle` in `controller.ts`): the floor is 12, an instant waits for any creature
under 15 to attack its caster, a commander is held from as any creature is, and a mana creature
has no exemption. Three things came with them, and one was tried and taken back:

- **Burn that kills is removal.** The floor read only a destroy, an exile or a bounce (damage
  weighs less than decisive in `slotStrengths`), so no burn spell had ever been held: Abrade went at
  a Fyndhorn Elves and Lightning Bolt at a 2/1. A slot dealt damage that kills its target is read
  as the others are (`effectSlotDamage`). A fight, and damage equal to a creature's power, are
  still outside it.
- **A spell that takes several creatures is priced by all of them.** Read a target at a time, and
  a group by its first member, Reckless Spite waited for a creature that cleared the higher floor
  by itself.
- **A spell that returns itself is never held** (`returnsItself`): Spit Flame comes back each time
  a Dragon enters, so it isn't a card spent. The judge found it once burn came under the floor.
- **Tried and taken back: twice the engine credit.** So that a creature drawing a card a round
  cleared the higher floor on any body, an engine counted 12 a card for an afternoon, where the
  search's ranking counts 6. Of the 18 casts in 100 games that cleared the floor only for that,
  three were Swords to Plowshares or Lightning Bolt at a two-mana commander on the caster's second
  turn, and every one of the 18 was followed within two rounds by something far bigger with no
  removal left. It is `rankValue` again, as change 1 said.

The gate has a board for each hold, every one failing on the build before: "holds Dreadbore from a
vanilla 3/3" (1), "holds Murder from a Juggernaut that isn't attacking it" (2), "holds Murder from a
vanilla commander that isn't attacking it" (3), "holds Swords to Plowshares from an early Llanowar
Elves" (4, the old board turned round) and "holds Lightning Bolt from a Llanowar Elves and a
vanilla 3/3"; and beside them what a hold mustn't cost ("spends Dreadbore on a 4/4 flier for
five", "spends Murder on a Juggernaut that attacks it", "spends Lightning Bolt on a creature that
draws its controller cards").

### The census, before and after

The same 100 games' pools and seeds, `bot:removals`:

| | before | after |
|---|---|---|
| removal spells a seat a game | 0.73 | 0.73 |
| cast by the caster's third turn | 51 (17%) | 44 (15%) |
| cast by the caster's sixth turn | 62% | 64% |
| the caster's only removal spell | 93% | 93% |
| instants cast in the caster's own main phase, nothing on the stack | 69% | 68% |
| removal left in hand at the end, a seat | 0.09 | 0.09 |
| aimed at a commander | 34% | 35% |
| at another creature card | 47% | 43% |
| at a noncreature permanent | 16% | 18% |
| creature cards hit: worth, quartiles | 7.5 / 12.5 / 17.5 | 10.5 / 15 / 19 |
| creature cards hit worth under 6 | 17 | 6 |
| worth under 12 | 64 (47%) | 39 (31%) |
| worth under 12 and no engine at all | 33 | 9 |
| a mana creature hit | 15 | 5 |
| a mana rock hit | 24 | 25 |
| something worth 8 more came within two rounds, no removal left for it | 36% | 27% |
| the same after a creature card that isn't a commander | 42% | 31% |
| game length, median turn | 34 | 34 |

**The four changes moved what removal is aimed at, and nothing else.** The small targets are
mostly gone (what is left under 12 is fights, a bounce of three at once, Spit Flame, a spell cast
as one face of a two-faced card, which the floor never reads, and a combo piece taken by the threat
response), and a removal is followed by something far better a quarter less often. But a seat
casts exactly as many removal spells as before, as early as before, almost always the only one it
holds, and an instant still goes out in its caster's own main phase. A spell held from one target
is cast at the next one over the floor, and in a four-player game there nearly always is one: a
commander has 5 on the scale, and anything that draws or makes tokens counts as an engine. So a
floor is the wrong tool for "less proactive": it makes the bots choosier, not slower.

### The judge

`bot:judge --kind removal --base origin/main`, 21 games (three pods from the user's kept games, four
from the pools, seeds 1-3): 273 removal decisions, 21 where the builds differ. The new rules were
better in 9, the old in 8, 4 even; net −11.1 points for the new rules (gained 181.9, lost 193.0),
their own life −18, their opponents' −3, and one line where only the old answer left the decider
out of the game. A wash two rounds on, which is where a hold reads weakest: the evaluation that
judges is the one the hold overrules, and what the card was kept for mostly comes later.

Read on their boards, the ones the old rules won: Damn at an Elvish Archdruid in a Lathril deck
(a lord and the deck's mana, 6.5 on the scale: the worst single hold), Abrade's artifact mode at a
Solemn Simulacrum, Terminate at Goddric, Feed the Swarm at a Dragonspeaker Shaman, Infernal Grasp
at a Jaspera Sentinel on the caster's second turn, and Anguished Unmaking moved from a commander
under the floor to an enchantment (the one case of the spell going somewhere worse instead of being
kept). The ones the new rules won: Unlicensed Disintegration at Felothar the Steadfast and not at
Emmara, Infernal Grasp kept from an Archon of Emeria and spent on Kardur a round later, Swords to
Plowshares kept from a Scaled Nurturer and from a Faeburrow Elder, and a Jeskai Striker seat that
stayed in the game where the old rules' Pongify left it out.

The judge's totals before it read each held spell once were 140 disagreements and −892 points:
one Abrade the new rules held was asked for at 25 windows, each played on and added. That is fixed
in the tool (`docs/bot-methods.md`, "Judging a change").

### What is left

In the user's own game (`YGMLQ`), the Infernal Grasp at a two-mana 3/2 is now held, and the Swords
to Plowshares at Agent Venom on the user's third turn is not: Agent Venom draws a card when a
creature dies, which is an engine, and an engine clears the floor. What still reads as eager,
measured:

- **Removal goes out as it is drawn**: 93% of removal spells are the caster's only one, 64% are
  cast by its sixth turn, and seats end the game holding 0.09. Changes 1 to 4 did not touch this.
- **Instants are cast as sorceries**: 68% in the caster's own main phase with nothing on the stack,
  and one of 248 in another player's end step. An instant kept until the turn before its caster's
  own, or until its target attacks or is enchanted, would be the largest visible change; it needs
  the bot to keep mana open on the other turns, which nothing does today. (Built the same day: the
  next section.)
- **A third of removal goes at commanders**, two thirds of that by the caster's sixth turn.
- **Mana rocks** are still the search's: 25 hit, 18 of the 44 removals in turns 1-3 are at a
  noncreature permanent (Sol Ring 4, Fellwar Stone 3). This is change 5.

## An instant's removal waits for its moment (built 2026-12-19)

The user's answer to "what is left" was to build the timing next. `waitsForItsMoment`
(`controller.ts`) and `EvalBotOptions.instantsWait`, on by default.

**The rule.** An instant whose removal is aimed at an opponent's creature is not cast in a window
that isn't its moment. Its moments: the creature is attacking the caster or blocking one of its
creatures; something on the stack is the creature's doing or is being done to it; or it is the end
step of the turn before the caster's own, when the mana is gone otherwise. Never waited on:

- **an engine** (`engineScore` of a card a round or more): what it keeps doing is lost to its
  controller from the turn it dies, so sooner is better (since 2026-12-31 only one that earns on every
  turn, or as its controller's turn comes: the last section);
- **a creature one hit from ending the caster** (its power the caster's life or more, or a
  commander that far from 21): one protection spell before the attack and there is nothing to aim at;
- at 10 life or less, when the card would be discarded, while a spell-count payoff of the caster's
  waits for the spell (Shiko's Flurry copies the turn's second), or where the cast clears the way
  to a kill.

A noncreature target, a fight, and a spell cast as one face of a two-faced card are outside it, as
they are outside the floor.

**The mana is kept.** A bot that taps out on its own turn never has the instant open when its
moment comes (the lesson of `holdsForASpell`: Transcendent Dragon sat in hand for 40 turn starts).
So v2 scores the waiting cast as it does any play, and only where it is the best one is it kept:
`instantHeld`. For the rest of that turn, if the turn is the caster's, nothing is played that
would leave the instant uncastable (`spendsInstantMana`, asked of the engine on the board each
play leaves), and no turn plan is made over that mana. On the other players' turns, where its moment
is, the mana was left to anything that beat passing until 2026-12-30: with Infernal Grasp held at 37
points over passing for Toralf, the last two went on Dina, Essence Brewer for a third of a point.
Now nothing below the held instant takes it there either, or, with something on the stack to answer,
nothing that gains less than half as much. A bot that would rather develop than
remove still develops; what changes is when the removal it chose is cast.

**The first cut was by what the creature is worth** (an instant waits under 24 on the search's
scale). By that, Sheoldred, the Apocalypse waited a round and a vanilla 12/12 died at once. The
engine test replaced it.

### Measured

`bot:removals`, the same 100 games' pools and seeds, every seat with the wait against every seat
without (the "after" column of the table above):

| | without | with |
|---|---|---|
| removal spells a seat a game | 0.73 | 0.68 |
| instants cast in the caster's own main phase, nothing on the stack | 168 of 248 (68%) | 145 of 232 (63%) |
| instants cast on another player's turn | 57 (23%) | 72 (31%) |
| instants at a creature attacking the caster | 2 | 8 |
| instants in another player's end step, nothing on the stack | 1 | 10 |
| something worth 8 more came within two rounds, no removal left | 27% | 29% |
| removal left in hand at the end, a seat | 0.09 | 0.09 |

`bot:versus`, 48 tables from the four pools, every deck taking the tested seat once (192 games, work
clock): the seat with the wait won **25.0%** against three without (even is 25%; 95% 19.4 to 31.6),
for 5% more thinking a game. That run was before the one-hit, spell-count and tie-with-a-pass
exceptions, which the gate asked for.

**What it says.** Waiting costs nothing in games, and changes less than the 68% suggested, because
most of the bots' instant removal is aimed at engines, where waiting would be wrong: of the instants
still cast in the caster's own main phase with the wait on, two in three are at an engine (97 of
145), a fifth at a noncreature permanent (31), and the rest are fights and two-faced cards the rule
doesn't read. What is new at the table: a body is answered when it attacks the bot or at the end
of the turn before the bot's own.

The gate: "keeps Murder through its own main phase from a Craw Wurm that isn't attacking it" and
"keeps its mana for the Murder it is holding" (both fail with the option off), "casts the Murder it
kept at the end of the turn before its own" and "kills an engine at once, in its own main phase".
Nine older boards asked which creature dies with an instant in the caster's own main phase: six
ask it with a sorcery now or as the creature attacks, and three found the exceptions above.
`test/bot-instants-wait.test.ts`.

## An engine waits for its controller's turn (built 2026-12-31)

The user asked whether what the cards were measured to be worth (`card-strength.md`) could make the bots
feel more like people, even where it wins nothing. What people aim at turned out to be what the bots aim at
("What people aim at" there). When they fire is not. Of 51 instants people sent at a creature in the kept
games, 39% were cast in their own main phase, and of 56 by the bots since the wait above 75%: two in three at
an engine, which the wait let through at once.

So an engine that earns on its controller's turn alone (Hero of Bladehold, Meren) is waited for till that
turn begins, its mana kept: nothing is lost by it, and something worse may come down first. One that earns on
every player's turn (`earnsOnEveryTurn`: Consecrated Sphinx, Sheoldred, the Apocalypse) still dies at once.

The boards at which someone held such an instant as their turn began, 100 of people's and 349 of bots', the
round played by the bots before and after (`.scratch/strength/three/holdsave.mjs`, `holdplay.mjs`):

| | people themselves | before | after |
|---|---|---|---|
| people's boards: in the own main phase | 15% | 25% | 14% |
| later in the round | 23% | 28% | 34% |
| bots' boards: in the own main phase | | 18% | 11% |
| later in the round | | 21% | 28% |

**It costs nothing.** The 47 boards the two play differently, each round over six fresh deals with the hidden cards dealt
anew, scored as the caster's next turn begins: +0.1 ± 1.2 points of win chance each, ten better and seven worse by two points or more.

Four gate boards that asked which creature dies had an instant in the caster's own main phase again; they ask it on the
creature's controller's turn now. New: "keeps Murder for the turn of an engine's controller, in its own main phase".
