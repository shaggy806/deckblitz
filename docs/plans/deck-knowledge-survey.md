# Bots on decks they have never seen: what the survey found, and what to build

Status: **in progress** (written 2026-12-14 at the end of the cloud session that ran the survey;
nothing below is built except where it says so). The user's goal: the bots understand a player's
uploaded deck better, **and players notice no difference unless a change is proved to help**. Every
bot change here is therefore an option that is off by default until its boards pass and a bench
says it wins more. The detail of the measurements is in `docs/bot-gaps.md` ("The bots read their
deck's payoffs and enablers", "A win-the-game card whose condition is already met is held for other
plays") and the leads in `docs/backlog-notes.md` ("Random-deck survey").

## What was asked and what came back

The question: when a bot plays badly on a deck nobody tuned it for, is it because it doesn't
understand the deck (a payoff and what feeds it), or is it play any deck would show?

| | Random decks (`random:N`) | EDHREC average decks |
|---|---|---|
| Games through `deck:lens` | 29 | 8 |
| Pods through the misplay screens | 11 (`bot:hunt`) | 8 (`bot:losses`, `bot:flags`) |
| Generic misplays | 5 (one fixed) | 1 |
| A card misvalued | 0 | 1 (Test of Endurance) |
| Payoff and enabler in the wrong order, replayed | 0 | 2, a card each |

- **Mostly generic.** Nothing the screens flagged was about the seat's own deck.
- **Real-shaped decks raise the stakes.** At an enabler's cast its payoff was on the battlefield
  or castable 51% of the time on the average decks against 36% on random ones, and same-turn wrong
  orders came 1.3 a game against 0.4. Random decks understate it; use the average decks from here.
- **The bot knows the order and loses it on a crowded board.** Both replayed wrong orders pass as
  small boards (`scripts/probes/payoffs.mjs`). In the games, the casts came from 60-80 simulations
  over many candidates and a turn-plan replay.
- **Measured pair tables are not worth building** (`deck:pairs`: ~20 CPU-minutes a deck, 89% of
  pairs unique to one deck). The paper reading (`deck:read`, 5 ms a deck) is the only part cheap
  enough to use at play time.

## The work, in order

### 1. A win condition the board already meets is priced as a win

**Done 2026-12-14** (`COMPLETED.md`, "Bots"): the `winAhead` feature (`features.ts`), weight 40, on
by default. The exception to "off until benched" is that no bench can judge it: the bench decks hold
one of the nineteen cards, and its condition reads 0 until met, so every bench decision is the same.
Six boards and two gate scenarios hold it, each failing at weight 0. Left: Approach of the Second
Sun and Thassa's Oracle win as an effect resolves and have no board. What was planned:

The largest single loss found: Oloro won three of its turns late.

- **Board:** `npm run bot:probe -w engine -- alt-wins --log --scores`. The second board fails
  (marked `known`): at 60 life v2 casts Wrath of God and a Signet before Test of Endurance.
- **Why:** the cast scores about 7 over passing, an enchantment's worth. `effect-worth.ts` prices a
  `win-game` *effect* at 100 (`case "win-game"`), but a permanent whose trigger will win at the next
  upkeep is never asked: the rollout ends before that upkeep.
- **To find first:** where a permanent's standing triggers are priced for the turns ahead (the
  2026-12-13 "deals damage every time a creature enters" work, `COMPLETED.md`, is the nearest
  precedent), and whether an intervening `if` is evaluated against the current state there.
- **Build:** a triggered ability whose effect is `win-game` for us and whose `if` holds now is worth
  what a lethal attack is; one whose `if` is some way off is worth a share by distance (life 40 of
  50). Other alt-wins to put on boards beside it: Felidar Sovereign, Approach of the Second Sun,
  Thassa's Oracle with a small library, Revel in Riches.
- **Done when:** the `known` board passes (drop the mark), the first still passes, a gate scenario
  in `src/bot/scenarios.ts` holds it, and `bot:ab` on the bench decks is no worse.

### 2. `payoffFirst` reads any payoff, through the deck reading

This is where the deck reading earns its place, and it needs no deck: it is a fact about two cards.

**Built 2026-12-14, off by default; the bench is what's left.** What the desktop found, which
changes the plan below:

- **Neither captured turn was an order lost to a tie.** Both replayed from a snapshot of the turn
  (`bot:watch --snapshot-at`, pod 7 with `--options '{"weights":{"winAhead":0}}'` so Oloro plays as
  it did). Baylen, turn 21: Caretaker's Talent was not castable when the second Hare Apparent was
  cast (the Hare was the only legal cast; the Rabbits it made paid for the Talent through Baylen),
  and at the turn's first decision the choice was the Talent and a Hare, a card, against a Hare and
  Second Harvest, which the plan scored 3.8 higher. Sephiroth, turn 28: the plan was Merciless
  Executioner then The Meathook Massacre, and Morbid Opportunist then the Executioner replays 10.6
  below it. So "both captured turns play payoff first" is not a test of this, and is dropped.
- **`payoffFirst` is left as it was.** It returns one payoff, the first in hand order, and under
  the reading that was a payoff the line never casts (The Meathook Massacre, Pawn of Ulamog), which
  moves nothing. The reading is asked of the plan's own line instead (`planLines`,
  `bot/payoff-reading.ts`'s `readingPays`): a permanent the line casts after a card that feeds it
  is moved just ahead of that card and kept when the line scores no worse; and a castable payoff
  the line never casts is put in ahead of the card that feeds it (up to three tried), kept only
  when that line scores better.
- **Judged on the survey's eight pods, seed 1** (`bot:judge --kind priority --options
  '{"payoffReading":true}' --base self`, 28 minutes): six decisions differ, none worse. Four are
  even (the same cards the other way round). Two are Baylen's turn 25, a token doubler ahead of the
  Hare Apparents: Doubling Season first, +295 points played on, and Anointed Procession first, +396
  with an opponent out a turn sooner. Net +690, own life -4, opponents' -20. One game's two
  decisions carry all of it: a direction, not a measurement.
- **Seeds 2-4 of the same pods** (24 games, 2 h 34 min, one game alone 9222 s): three decisions
  differ, all even, net 0. Over the 32 games that is nine changed decisions, two better, seven
  even, none worse: safe, and about one decision in three or four games.
- **On since 2026-12-21**, with the payoffs a cast sets off by itself read too and the payoff tried
  before the planner's lines (`COMPLETED.md`): the kept games' turns played again (`games:turns --
  again`) can measure a change this rare, 10 turns better and 1 worse of 751. What was said then:
- **Left off by default.** A change that rare is below what `bot:ab` can see, so no bench is
  planned for it alone; it is worth another judge run when the reader names more pairs (step 5's
  blind spots), and `deck:lens` again then. No behavioural gate holds it: the small boards (a doubler before the token maker
  included) pass with the option off, as the survey found for the others, so the test of it is a
  crowded board, and the unit tests hold the reading alone (`test/bot-payoff-reading.test.ts`).
- **The commander sacrifice** was real, and is gone on the build of 2026-12-19: on the same
  snapshot the seat gives up a 3/2 token to its Executioner, each answer priced by the turn planned
  from it, and v1's own order now gives up first what brings itself back (`COMPLETED.md`).

What was planned:

- **What exists:** the turn plan already moves a payoff to the front of its line when that scores
  no worse (`EvalBotController.planLines`, "The payoff first, when that costs nothing";
  `lastPayoffAhead`). Which card is "the payoff" comes from `payoffFirst` (`controller.ts`), and it
  knows two kinds only: a cast trigger (`isCastPayoff`), and an enters trigger whose filter fits
  *the other card being cast* (`entersPayoffFilters`).
- **What it misses, both replayed:** a token payoff fed by a creature whose enters ability makes
  the tokens (Caretaker's Talent behind Hare Apparent: the Hare is no token), and a death payoff
  fed by an enters sacrifice (Morbid Opportunist behind Merciless Executioner).
- **Build:** `readCard` (`src/deck-reading.ts`) already gives each card its `wants` (channel and
  filter) and its `makes` (channel, objects, rate). A payoff for `payoffFirst` is then any castable
  permanent with a want that another castable card's make fits (`fits`), where the make happens as
  that card is cast or enters (`rate: "once"`). Cache the reading per card name. Keep the two
  existing kinds as they are; the reading adds candidates, and the plan's "no worse" test still
  decides.
- **Behind an option:** `EvalBotOptions.payoffReading`, off by default.
- **Boards first:** the two turns as scenarios. Capture them the way the Kaervek position was (a
  controller wrapper that writes `game.snapshot()` at the decision: see the commit that fixed it,
  `git log --grep "kills the seat itself"`): the average-deck pod 2 seed 1 turn 21 (Baylen) and pod 7
  seed 1 turn 28 (Sephiroth), count budgets. The small boards in `payoffs.mjs` already pass and must
  keep passing, with the control board ("nothing making tokens") the check against overshooting.
- **Judge:** `bot:judge --kind priority --options '{"payoffReading":true}' --base self` on the
  average-deck pods (what changed and whether it was for the better), then `deck:lens` again (the
  wrong-order count should fall), then `bot:ab`.
- **Done when:** both captured turns play payoff first, `bot:judge` nets positive, the bench is no
  worse. Only then does the default change, with an update note.
- **Also noticed on the Sephiroth turn:** it sacrificed its commander to its own Executioner with a
  Reassembling Skeleton beside it. The small board sacrifices the Skeleton. Check it on the captured
  position: it may be the same crowded-board loss or a commander-specific pricing.

### 3. The generic leads

`docs/backlog-notes.md`, "Random-deck survey" (b)-(e), and Bello's two blockers tapped for a draw
spell facing thirty Rabbits (`docs/bot-gaps.md`). Each is one read with the `bot-misplay` skill: the
replay line is recorded with it. In order of what they cost: Kilo's lands (a seat at 0 lands),
Bilbo's attack with the blocker it needed, Bello's blockers, Nefarox's blocks, Clockspinning.

**Read 2026-12-14.** Three are real and two are not; each real one is in `docs/bot-misplays.md`
with its replay line and has a `known` probe board or a BACKLOG "Bots" line.

- **Kilo's lands: real.** Soratami Mirror-Mage returned three lands to bounce one creature for a
  turn, twice (4 lands to 1, then 3 to 0). The evaluation prices three lands in hand as three
  cards. A weight for lands in hand behind the first (`spareLands`) stops it on the real board at
  -2, and was judged there on eight pods' own turns: seven decisions differ, one better (+122),
  three worse, three even, net +61 on that one decision. **Left at 0** then; the lead was bounce
  priced as tempo, not the lands. Fixed 2026-12-21 with that built (`comingBack`) and only the lands
  a line returns counted (`landsReturned`).
- **Bilbo's attack: real.** At 15 life in front of 30 power it attacked for 1 with its only
  flying blocker, and died two turns later to exactly lethal. An option that charges an attack
  for the damage it lets through while the seat is in danger (`dangerHold`) holds the blocker on
  that board. Judged on ten pods, three seeds (30 games, 478 attack decisions): three differ.
  Bilbo's is better (the old answer is out of the game), one is worse by 2.9, and one is worse
  outright: Maralen at 6 life held its commander home and died, where the attack removed the seat
  that killed it. One for, one against, at the size of a game each. **Left off.**
- **Bello's blockers: real, no fix.** Every crackback reading says the seat is dead whatever it
  holds, so the tap guard lets it tap two of five blockers for mana; it then lived three more
  turns and died to an attack it blocked three creatures of. "Dead anyway" is read from a
  crackback that assumes every opponent swings everything at us.
- **Clockspinning: not a misplay.** It was the turn's second spell with Saruman the White out
  (amass).
- **Nefarox's blocks: gone.** The seed no longer plays that way; its seat wins the game.

What the three real ones share: the bot was right by its own numbers, and the numbers were short
in a way a single weight or guard does not fix without costing as much elsewhere. Neither option
is worth a bench.

### 4. A wider survey, on the desktop

The cloud session had four cores and lost two runs to restarts. On the desktop:

```bash
npm run build -w engine
npm run decks:average -w engine -- --from 20 --count 100      # ~2 minutes, one request a second
PODS=$(npm run -s decks:average -w engine -- --pods 25 | paste -sd';')
npm run deck:lens -w engine -- --decks "$PODS" --max-turns 48 --parallel 12 --log > .scratch/lens.log
npm run bot:losses -w engine -- --decks "$PODS" --seeds 1 --parallel 12 --game-minutes 25
```

- The average decks are gitignored (`.scratch/edhrec-average/`): fetch them again there. The 32 of
  this survey are commanders ranked 20-53; `--count 100` reaches about rank 125.
- `bot:flags` takes the pods in one `--decks`, `;` between them, as `bot:losses` does (2026-12-14).
- The idle screen has no command of its own: `node scripts/random-hunt.mjs --one --decks "<pod>"
  --seed 1` prints its findings as an `@@hunt` line.
- **Players' real decks beat both stand-ins.** `npm run games:pull` copies the live site's kept
  games, each with its seats' deck lists; `bot:flags -- games/<day>/*.json.gz` screens them as
  played, and a seat's deck as a `.json` file seats in any `--decks` tool. That is the survey to run
  once before changing a default.
- A game is about 3-15 minutes on count budgets and one in ten runs far longer. Since 2026-12-15
  the surveys play on the work clock (`--budget work`, `engine/scripts/bot-clock.mjs`), where a game
  takes a minute or two and still replays move for move; `--budget count` is the old way.

**Run 2026-12-14, the average decks' half.** 100 decks, 25 pods, `bot:losses` at seed 1 (36
minutes at ten at a time; 23 games finished, two stopped at 25 minutes): 65 seats out, 9 flagged.
On Windows run the script itself (`node scripts/bot-losses.mjs` from `engine/`): 25 pods of file
paths are too long a command line for `npm run`. Four were replayed:

- **K'rrik: real, new.** Paid Vilis, Broker of Blood from 26 life to 2 for 24 cards in an
  opponent's draw step and died to the next ping (`docs/bot-misplays.md`). A price on the last
  points of life (`lifeBrink`) fixes its probe board and judged worse on nine pods' own turns: a
  seat at 5 life kept the 2 life its removal cost and died to the target. **Left at 0.**
- **Eriette: the dead-anyway attack again** (25 life, a 2/2 sent into 52 power of Gods): a third
  seat in the band Bilbo's and Bello's are in.
- **Isshin** was milled out by Hope Estheim and **Ghyrson Starn**'s unplayed Scouring Sands would
  have killed two tokens: neither is a misplay.
- Unread: the five others flagged (four "own turn" deaths at 1-3 life, two "tapped away" three
  turns before the death), `deck:lens` and `bot:flags` over the 25 pods, and the 50 kept games
  pulled this day (`games/2026-12-11` to `-15`), which are the survey to run before any default
  changes.

**Run 2026-12-15, the decks people played.** `bot:flags` over 126 of December's kept games: 97,959
bot decisions, 4 flagged, every one a spell an opponent's response fizzled. `bot:losses` on ten pods
of 39 played decks, seeds 1-2 (17 games finished): 51 seats out, 5 flagged, all replayed:

- **Captain N'ghathrod: real**, the dead-anyway tap again (`docs/bot-misplays.md` 2026-12-15).
  `nearlyDead` fixes the board and changed three own-turn decisions in 17 games, all even: **off**.
- **Inniaz** let Illusions of Grandeur's upkeep go, lost 20 life and died by one; **Hearthhull**
  attacked into the Tifa that then killed it. Neither is changed by the option.
- **Ryan Sinclair** and **Sonic**: not followed further.
- The reader finds no theme for the commander in 11 of the 39.

Not run: `deck:lens` and `bot:flags` over either set of pods. What held the survey up was games that
take an hour or more; that work is `docs/bot-gaps.md`, "Speed and budgets".

### 5. Tool fixes worth an hour

- `deck:lens` (all three done 2026-12-14): drop pairings through a card's own death (`dies: its own death` themes), and don't
  count the commander as castable-beside when its tax is what holds it; a per-game time limit, so
  one game can't sink a run (Lens A lost a pod that ran past 90 minutes). **Done 2026-12-14**
  (`--game-minutes`, 30 by default: the game is stopped and its turns so far counted).
- `bot:flags`: split `--decks` on `;` as `bot:losses` does. **Done 2026-12-14**, with `--options JSON`
  on `bot:probe` and `bot:watch` (an option or weights for the seats, so a board or a game is played
  with an option that is off by default, or as it was before a weight).
- The reader's blind spots met on real commanders: ninjutsu and the top of the library (nothing read
  for Yuriko), win conditions (Test of Endurance isn't a payoff for lifegain), and almost nothing
  for Kenrith. Fill these only as step 2 needs them.

## What not to build

- **Pair tables, or any per-deck precompute.** Measured and too dear for what it finds.
- **Payoff values from the reading** ("size times how often the deck does it"). The boards show v2
  already values these payoffs correctly when it looks; the loss is in which line gets tried.
- **Anything on by default before its bench.** The Kaervek fix is the one exception already made:
  a bug, with a test, not a judgement.

## Already done in that session

- The reader and its tools: `deck:read`, `deck:pairs`, `deck:lens`, `decks:average`
  (`engine/CLAUDE.md` lists them).
- Fixed: a seat aiming its own damage at itself when every answer left it dead to the swing back
  (`COMPLETED.md`, 2026-12-14; `test/bot-answer-kills-self.test.ts`).
- Boards: `scripts/probes/payoffs.mjs` (five, all pass), `scripts/probes/alt-wins.mjs` (six, all
  pass since step 1).
