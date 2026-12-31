# Bot methods: how to find, judge and ship a bot change

How the bot work is done, and the traps in it. Written 2026-12-15 from session notes, so a figure
here is as old as its date. The design is in `docs/plans/bot-effect-knowledge.md` and
`bot-next-steps.md`; the tools are in `engine/CLAUDE.md`; open work is in `BACKLOG.md` "Bots";
things measured and left are in `docs/backlog-notes.md`.

## Finding a misplay

- **Screen first, then read.** `bot:losses` flags the eliminations worth reading and prints a
  `bot:watch` line for each; `--snapshot-at N` on that line saves the board. A flag is a reason to
  read, not a verdict: about one flagged loss in five was a misplay (2026-11-15), and its label can
  be wrong about the cause (a "wipe unplayed" the deck couldn't pay for).
- **New decks find more than new seeds.** The 69 tooling precons (`engine/data/tooling-precons.json`)
  flagged 17% of losses against 10% on the usual pods. Nothing under `src/` may read them, and
  players never see them (the user's condition, 2026-11-16).
- **Rebuild the board before believing it.** Three logged "misplays" were judgment calls on their
  real boards. Print the forced attackers and the per-opponent numbers first.
- **Ask the engine what was legal.** A candidate missing from the list is the finding as often as a
  bad score: a lethal spell "left in hand" was a cast never offered.
- **Read one real turn end to end before blaming the design.** The third bot's poor showing was a bug
  that cast one spell a turn.
- **Ask what a bot never does.** `bot:census` puts every card in its hand, and every ability on its
  board, on three fair boards. A card it never uses is dead in every deck that runs it, and no game
  will flag it: no extra turn had ever been taken (2026-12-16).
- **Watch the decks it wins least with.** `bot:field` ranks a folder of decks. Commanders that win
  real games stood at the bottom (Kinnan, Sisay, Deadpool), and one watched game of each showed a
  Pact it couldn't pay for, a won loop stopped after one kill and a mana rock cast for nothing.
- **Let v2 say which of its own decisions it would take back.** `bot:regret` plays the bot's answer and the
  others on over the same reshuffled deals. The decision it names is often not the wrong one: "attack with
  nothing" beat an attack by 75% because of a reanimation two steps later. Play both lines out and read them
  (2026-12-17).
- **Set the bot beside a person, turn by turn, and have agents judge blind.** `npm run games:turns` plays today's bot
  through every turn a person took in a kept game; agents read the two turns without knowing whose is whose. It sees
  what the bots misvalue, which their own playouts can't, for no playouts at all. Its strong calls are leads: about one
  in ten was a fault (2026-12-17). Play out only what stands up to reading.
- **The slight calls mostly wash out.** Every turn judged better the person's way, down to the slightest, asked again with
  four times the clock and played on over shared deals (2026-12-28): of 39 clear or serious calls 17 were a fault, of 39 slight
  ones four, one free point of damage each time. Read the slight ones for a cause that comes twice, not one by one. And drop
  what a person took back from their turn first (a record's `take-back`), or a turn half undone is judged as played.
  The older games the same day said the same at five times the size: of 235 turns judged better the person's way, played on
  over eight deals, 55 were, 28 were worse and the rest level. A judge's word is a place to look; only the deals are a finding.
- **Set what a look-ahead imagines beside what happens.** Every attack the bot made on 1,105 turns, played out once with the
  blocks its stand-ins make and once with those the real seats do (2026-12-28, 432 attacks, ten minutes): the gaps sorted
  themselves into first strikers, chumps and one card, and one of them the other way up was a seat that chose to die.
- **Try a cause in memory before proposing its fix.** Node's `registerHooks` hands `engine/dist/controller.js` over with a few
  lines changed, no build and nothing on disk, and every saved turn is played again in minutes (2026-12-28). It said which
  judged turns a cause really explains (three gang blocks blamed on it weren't), how many others it moves, and that one
  convincing idea is worth nothing (the chumps, in "Tried").
- **Count what people and bots do in the same spot, over every kept game.** A record's `end` names the winner, so
  what people win is read in seconds: 30 of the 46 games they finished against three bots in December 2026, where an
  even seat wins one in four. A bot in the same seat with the same deck won 34% ± 4 of 198 games at 62 of those
  tables, so the decks are the smaller part of it. Then one spot at a time, off the replays: with two opponents left
  and 50 points between them, people attacked the one behind in two attacks of ten and the bots in six (2026-12-23).
  A difference is a place to look and not the fault: a quarter of those attacks were creatures that had to attack
  and couldn't go at the leader, most of the rest were worth no less than people's, and what was wrong was the kill
  among them. And people's games were against the bots of their day.
- **Look for the outcome itself, exhaustively, and count what the bot missed.** `bot:kills` tries every line of three plays
  on the kept games' turns until someone dies, whatever the bot would list, hold or have time for, and then has the bot play
  the turn. The misses came in kinds, each a few lines to mend: spells cast by mode never read, one ability's thirty targets
  taking every try, an Equipment and its equip two moves apart, double strike left out of v1's arithmetic (2026-12-22). It
  also says when to stop: 2 of the 109 kills that win the game were missed then. Ask it again when the decks change: with
  players' own decks in every seat it was 9 of 138 (2026-12-30), for two kinds no kept game had shown, a pump the open mana
  pays for after blocks and two plays of which one does most of it alone. Three of the 4 left need a card not yet drawn. The other outcome worth the same, a turn the
  seat lives through, was counted the same way over 148 games: 25 turns ended dead on the board, two plays of any kind found
  a way out on 3 of them, and those lived 5 deals in 12 where the bot's own turn lived 2. Nothing to build there.
- **Count what a limit cuts off.** The bots look at so many of everything, best first, and a list whose order is wrong for
  one question hides its best answers past the end, where no log shows them. Ask the kept decisions a limit bites on again
  without it (a constant read from the environment in `engine/dist`), and read where the answer gains (2026-12-22, some
  1,600 decisions). Eight targets a spell cost nothing: 3 answers of 298 changed at sixty. A dozen playouts a question hid
  All That Glitters from Zur's search, and Ghalta from Deflecting Palm's choice of a source behind twelve lands; forty
  cards a tutor hid Sol Ring. Give a bot `game.controllerView(player)`, not a view made by hand: one without its `player`
  gets v1's answer to every question, and the first run of this said no limit mattered.
- **A search that ends by itself may have ended early.** Neither time nor a limit cut the blocks short: the climb used
  nine simulations of two hundred and stopped where no one step helped. On the boards small enough, score every answer
  there is with the bot's own scorer and compare (2026-12-22): half of 454 kept blocks had eight ways to block, and a
  better one was left in one of eight. The same count said the attacks were fine, a quarter of a point short.
- **Count a lead before building it.** A play seen once in a game read by eye is a lead, not a rate. Ten left over from
  sixteen games were counted over the 564 kept ones in an afternoon (2026-12-22), and most dissolved: the bot did it
  rightly nearly every time, or the right play won no more often ("Tried", below).
- **Swap a deck's commander for one nobody can cast.** `bot:commanders` plays EDHREC's average decks of the most played
  commanders against each other, each deal twice with the real ones and the blanks changed round: how strong a deck is in the
  bots' hands, and how much of it is the commander (`docs/plans/card-strength.md`, "The commanders"). The bottom of the
  list and the games cut short are where the faults were: an hour of it found a 27-second wait in the engine and five plays
  of the quick bot's, one of them the live one's too.
- **Ask v1 the plain question too.** v1 plays every seat's part in v2's look-aheads. What it does for nothing, it does in
  every line v2 weighs, and v2 reads the thing as gone whatever it chooses: then a point of power is reason enough to
  give it up for real (Hajar, Loyal Bodyguard, 2026-12-31). A gate scenario asks only v2, which is right on the simple
  board. `.scratch/strength/three/protect.mjs` and `quiet.mjs` ask v1 about a card on a quiet board and on one where it
  matters, 2,000 cards in ten seconds.
- **Two turns with each commander out**, on seven lands of its own deck against real decks (`usewatch.mjs`), a hundred
  boards in a quarter of an hour, read by four agents (2026-12-31). Of 32 findings a dozen held, more than any screen of the
  night gave: two in code written that evening, and Tymna, Zuran Orb, Sephiroth, a commander's Feign Death. **Ask the bot
  its own numbers before believing one** (`usewhy.mjs`: each move's score, what was untapped, what was on offer). The
  commonest finding, mana left idle, was the boards' own: `debugSpawn` puts a land that enters tapped down tapped. And play
  such boards on the work clock: on real time with the machine full the bot had time for two simulations, and every odd play
  was the clock's.
- **A play the bot scores well and doesn't make has a guard over it.** Asked afresh, the same bot attacked with what it had
  kept home: its own score said +2.4, a share for "trades" took more than that off, and on another board "nothing" was what
  had been looked at when the time ran out (2026-12-31).
- **Two runs agreeing proves nothing if they are the same games.** Same first seed, same shuffles: a run before a fix and
  one after agreed at 0.95 on a number whose errors allowed for 0.4 (2026-12-30). Split one run into halves that share no
  deal, and ask what agreement its own errors would let through.
- **Deal a card at random and see who wins.** `bot:strength` plays quick bots with random decks and sets the seats the
  shuffle dealt a card early against the rest: 21,000 games of four seconds put ±2.4 points on each of 460 cards
  (2026-12-29, `docs/plans/card-strength.md`). A card worth less than one nobody can cast is one the bots hurt themselves
  with, whatever deck it is in, and no screen had flagged any: One with Nothing cast with six cards in hand. Never count
  the wins of whoever *cast* a card: they had lived to, and by that every seven-drop is a bomb. Finding the outliers takes
  an eighth of those games: screen wide, then play the two ends among themselves. Of the two dozen cards the quick bots lose
  with, few are the live bot's: `work:25` plays v1's pick when its time is out, so ask v2 on its full clock at the moments
  the card was cast before calling it a fault of the bots (Plumb the Forbidden: refused each time, 2026-12-29).
- **Score the quick bot's moves by the search's own count, and sum the losses by sort.** `bot:shortfall` plays quick bots with
  real decks and asks the full bot afresh at one move in eight: about 2,500 moves in ten minutes on nine processes
  (2026-12-30). What was done, against what scored best, says which rule is wrong, where a whole-game bench says only that
  one is: a third of all it lost was in which spell it cast first, and "the dearest", its rule since the start, was hardly
  better than any of them. `--options` keeps every option with its score, and an ordering of ten terms fitted to 1,500 such
  choices (`bot/cast-order.ts`) took five minutes to judge on games held out, and won 54.0% ± 3.5 of whole games against
  the old one. The score is the search's, so what it values wrongly this can't see.
- **A card's strength is over what else its mana would have cast.** Dealt among 250 of the strongest, the 74 best measured
  cards were worth 2.4 points where among ordinary ones they had been 11.1, and Sol Ring 13.8 where it had been 4.0
  (`bot:strength`, 2026-12-30). So the two ends played among themselves put the outliers in order and don't measure them on
  the first run's scale: never average the two.
- **Where the full bot did other than its own scores said, look whether it did it later.** `bot:own-scores` screens whole games
  for it. Nearly all such moves are passes that wait on purpose: a wipe for after combat, a Cyclonic Rift for the end step
  before its turn. What is left is short enough to read: the first night of it (2026-12-30, 640 games) found a Rift held while
  the game was lost, by a bot that had scored casting it right at every window, and in 40 games with real decks the mana of a
  held Infernal Grasp spent on a third of a point. Doomsday cast for a tutor the same day was of the kind, 40 points under
  passing by the bot's own score.
- **Read the games a run dropped before what it found.** An error, a draw and a game cut short are each somebody's fault: two
  card-strength batches had three real ones in their own files, one of them drawing a third of the games it touched, under a
  report that said "left out" (2026-12-29). Print every kind of error with its count, not the first few.
- **After a fix, replay the same seed.** A simplified scenario tests the cause that was guessed; the
  replay tests the game. A watched loss had four causes, and the scenario went green after the first.

## Causes that keep coming back

- **A rule that holds a card back asks what it could do later, and not whether there is a later** (2026-12-29). Removal's floor, an
  instant's wait for the attack and a wipe kept for a fuller board each lost the game to Felidar Sovereign with the answer in hand. A
  new one asks `decidesTheGame` first, and what is about to lose us the game belongs with `doomed` in `outcomeOf`, not in a weight.
  The next night an overloaded Cyclonic Rift was found held the same way through a turn that lost the game, its cast scored
  126 and the pass as the loss, so v2 asks it of every play that waits (`nowOrNever`), whatever rule made it wait.
- **A pass is a play to come, and something takes it for nothing to do** (2026-12-30). "Pass" was the best answer because the wipe,
  the raid creature or the removal was to come after the attack or in an opponent's turn, and then a rule that does something
  whenever the search passes did it with that play's mana: a suspend, a land that takes one back, an attack trigger's "you may
  pay", a cycle. Whatever acts on a pass, answers a question for mana or falls back when the clock runs out asks what is held
  (`heldPlay`, `instantHeld`: each says what it is worth) and whether it can still be made as it was chosen (`stillOffers`).
  And a check cut off by the clock isn't a no.
- **Out of time means the best found so far** (2026-12-30). The fallback asked whether any of the listed moves had been scored, and played v1's
  cast or passed where none had, over a pass scored as the win and over a kill found before the list was begun: a game each. Whatever
  is looked for ahead of the ordinary moves has to stand when the time runs out before them.
- **What v1 can't read is worth nothing, so a cost it can't read is free** (`effect-worth.ts`, `activationWorth`), and what is
  worth nothing it does. A discarded hand, two permanents sacrificed at once, and a creature for one damage counted as a card's
  worth were all paid for no gain (2026-12-29). v1 plays every seat in v2's look-aheads and v2's own when its clock runs out. A new
  effect or cost that can hurt its own player needs its case there.
- **Mana spent before the main phase looks free**: a rollout passes our own seat for the rest of the
  turn. The fixes are v1 look-aheads that v2 keeps. Letting the rollout play our turn on as v1 was
  built three ways and dropped (`docs/plans/bot-effect-knowledge.md`, "What a declined payment costs").
- **A board too wide to search** plays v1's casts unscored, so v1's own floor matters. Ask v1, and v2
  with an expired clock, the same question as v2: a whole family can be wrong in both and right in v2
  (every fog, every tutor with nothing to find, 2026-12-16).
- **A choice nobody names is the engine's default**: which creature a cost taps was never the bot's, so
  nothing could price it. Check that the action the bot returns says every choice the offer leaves.
- **An amount offered at its largest only** is right for mana, which empties, and wrong for anything
  that is spent: creatures, counters, loyalty, life. The amounts worth a rollout are those where
  something changes (`bot/relevant-x.ts`); between two of them the best is at an end.
- **Several targets chosen as the best one, two, three of a ranking** are right where each is worth the
  same whatever the others are (removal), and wrong where they work together or undo each other: copies
  of two cards that pay each other, two copies of a legend, the two creatures of Defense of the Heart.
  Such a set needs a search of its own (`bot/enter-together.ts`), and an order to look in, as a dozen sets
  is all a second holds.
- **One playout of something random is one draw of the luck.** Where a choice ends in a shuffle and a dig,
  average the leading ones over a few shuffles, the same ones for each.
- **A climb finds only what one of its steps reaches without getting worse on the way.** Blocks could be
  added and taken off, not swapped, and the better blocker lay past no block at all. And a step tries
  its few likeliest changes: anything that moves the ranking can push the right one out of them. Where the
  answers are few, list them all and add each up first; a sum over a whole answer orders them better than a
  climb does, and costs nothing (`bot/block-order.ts`).
- **Choices made one at a time never see what they do together.** Six triggers, 38 damage between them, each went at a
  creature with a player on 29: ask of the first whether all of them make the outcome that matters, and once it is
  begun ask again at each step, since the next search knows nothing of the last (`bot/finishing.ts`, 2026-12-22).
- **A plan is replayed on a key of the board it expects**: what the key leaves out is never looked at
  again (our graveyard, until a tutor found nothing).
- **The bill, or the reward, lies past the end of the rollout**, which stops as the next turn begins:
  an extra turn, a Pact's upkeep, a win at the next upkeep. Nothing the search plays out shows it, so
  it takes a feature (`extraTurns`, `winAhead`) or an upkeep played out (`next-upkeep.ts`).
- **A card in hand is an average card to the evaluation**, so any use beats holding it. The holds are
  hand-set floors in `controller.ts`; run the gate before trusting a new one.
- **A guard on single moves must also be asked of batches and planned lines.**
- **A searched answer starts from v1's and keeps it on a tie**: where v1 has no rule and the playouts can't tell
  the options apart, the first option listed is played. Set answers beside `AutomaticController`'s to find them.
- **The look-ahead's opponents are v1**, so a fault in v1's blocks or attacks is a fault in every score: when a
  prediction and the play made disagree, replay the look-ahead's own combat seat by seat and read its blocks.
- **An amount the bots can't read makes an aim blind.** A trigger's damage is read off its definition to pick what it kills, and a shape nobody read (Thor, God of Thunder's "that spell's mana value") goes at the biggest creature there,
  and is left out of whatever adds triggers up. List the pool's amounts by shape and see which come out unread (2026-12-28: 93 cards).
- **A tie with passing is a pass**, and a quarter of them are ties. Two lines that end alike after the opponents'
  turns may not be alike before them (a planeswalker that dies at four loyalty or ten).
- **A safety check that refuses a line refuses it however good it is**, so an error in its arithmetic costs
  whole games and shows nowhere: the score was right and never used. Print the check, not only the scores.
- **A rule that keeps something back is a price, not a ban.** Dropping every move that spends a held card's mana is
  right on the board it was written for and hides what it costs on all the others: no score is ever taken, so no
  trace shows a better play. Work out what the thing kept is worth by playing out what it answers, and subtract that
  (`answerPrice`, 2026-12-22: turns passed on nine mana for an Aetherize nobody attacked into).
- **When a check refuses the best move, ask it of the next one like it**, not only of doing less: an attack one
  player's blocks stop may be right at another.
- **Cautious arithmetic is right for calling a board safe, and wrong for calling it lost.**
- **A count made before the attacker's main phase is of a board still to be added to.** In another player's
  upkeep its swing is at its smallest. What could as well be done once the attack is declared (a crew, a
  creature's tap ability) waits for the declaration; the count is for what can't wait. A second look that plays
  the turn out with everyone passing never makes the attack at all (four finds in one night of `bot:hunt`,
  2026-12-19).
- **What the stack is going to do is part of the board.** A reserve held against the library's size isn't held
  with thirty draws waiting; a second removal goes at the creature the first is taking; a crew is activated
  under a crew. Ask what the stack leaves, not what is there now, and look for it where v1 answers on a spent
  clock: its "yes" to a free cast, a "you may" or a permanent put in is what runs away.
- **A new kind of move in the turn plan spends the old ones' simulations.** The plan has a fixed count, and a line
  it never reaches is a line it doesn't know. A move tried paid another way as each move resolved took the count
  from "power up, then equip", and the seat equipped alone (the judge, 2026-12-20). Try the new thing after a
  level's own moves are scored, a few times at most, and ask a changed position on main's build too: the judge
  finds these, a gate board built for the new move doesn't.
- **What the evaluation doesn't read shows when one thing is changed at a time.** Put a counter, a
  status or a designation on a fixed board, score it before and after, and read the rows that say 0: held
  creatures, Sagas near their end, rad and experience counters all came out of one such table in a minute
  (2026-12-21).
- **A trigger's rate is counted over the rounds its own permanent was out.** Counting how often players do a
  thing misses that the deck holding the card makes it happen: a player loses 0.25 creatures a round, but 0.9
  beside a card of theirs that wants them to die. Replay the kept games, count `ability-triggered` by trigger
  kind against the turns of its controller each permanent was there for (2026-12-21, a minute in eight processes).

## Judging a change

**Check the cause on the board before building its fix.** "It feared the commander with the counterspell in hand" (CHU9L-1 turn 36) was written up, backlogged and built before anyone looked at the mana: one land was open. The
fix was right and changed nothing there; the attack had another cause (2026-12-28).

**A gain on the board that showed it is not a fault yet.** Ask the same choice of every saved position like it before calling it worth
fixing. On 2026-12-24 three hunt finds of 23 to 47 points over 12 deals came to nothing or worse that way (`docs/bot-misplays.md`, evening).

- **Test games are for four players** (the user, 2026-12-29). Two are done in half the time and are another game: cards that feed on
  every opponent lose half their worth or all of it, and whom to attack and whose creature to answer never come up
  (`docs/plans/card-strength.md`, "Two players against four"). Of the games kept from the live site 85% have four seats.
- **To tune an order of search, score everything once and try the orders offline.** Every set on 49 boards
  took ten minutes; after that each order took milliseconds, and the weights could be read on boards
  they weren't tuned on. The first weights, guessed, had hidden that the table was worth having.
- **Better by the bot's own score isn't better until it is played on.** Blocks were: 51 changed, 2.6 ± 2.4 points of
  win chance. A tutor's finds weren't: thirty played to the end of the turn where six are came out 3.4 points higher
  and played on 10 ± 11 worse, since the best of thirty noisy scores is often the noisiest (2026-12-22).
- **A decision about building is judged by where the seat stands two and four of its turns on**, over the same
  deals, each position first squashed to a rough win chance (a logistic, 25 points a step). Which card a tutor should
  find (2026-12-22) couldn't be told by who won (the seats short of mana won 0 to 17% either way), nor by raw points
  (one swing from lost to won hides ten small ones), nor with stand-in players in every seat (they attack more than they
  build). One real bot in the seat, stand-ins in the rest and twelve deals a card did it: a hundred searches in forty
  minutes, to ± 2.5 points.
- **A play that reads like a blunder may rest on something face up elsewhere.** Play both moves on over
  a couple of dozen shuffles before calling it one: Chatterfang given up to his own ability looked like
  the worst play of twelve games, and a suspended removal spell was about to take him anyway (2026-12-16).
- **Read what the questioned move did before pricing what it cost.** A seat that died two turns after
  attacking with a blocker read as having thrown the blocker away; the attack was the turn's removal (its
  myriad copy set off Dragon Tempest and killed the commander it was dead to), and it ended the turn with
  the two blockers it needed. Read the whole turn in the log, triggers included, not the death backwards
  (2026-12-19).
- **The usual bar** (the user, 2026-10-05): the gate passes, `bot:diff` reads sane, ship it. A
  win-rate bench is occasional, over several changes, and bisected if it ever swings: 400 games
  resolve only about 4 points.
- **Lead with the net** (points gained less lost, and life), then the counts (the user, 2026-11-15).
- **`bot:judge` for rare decisions.** The sample decks almost never raise a payment, so `bot:diff`
  says nothing there: use the strong decks. It is noisy for big gaps; trust it where the two turns
  cast the same spells. Judge even a small rule on the pod it came from.
- **A rule that forbids attacks is judged by playing on.** Counting the deaths behind the attacks it
  would have stopped overstates it, since that can't see what staying home costs.
- **A rule that holds a spell is one decision, however many windows ask for it.** `bot:judge --kind
  removal` asks the old build at every window, so a spell the new build held was a disagreement at
  each: 140 rows were 27 situations, and one held Abrade was 25 of them and more than the run's net
  (−892 points as printed; once each, 12 better, 12 worse and a seat kept alive). The tool reads each
  once since 2026-12-19. And two rounds on favours the cast by construction: the evaluation that
  judges is the one the hold overrules, and what the card was kept for comes later. Read a hold by
  the census beside it (`bot:removals`: what removal hit, and what came after with none left) and
  by the lines only one answer lived through. Or play it out (2026-12-20): `bot:judge --deals 8
  --about wipes` (or the held cards' names) plays each held decision on over eight reshuffled deals to
  the end of the game, and gives the win-chance gap at 1, 2 and 4 rounds on and at the end, so a hold
  that pays later shows as a curve that turns. One playout of a four-player game to the end is a coin:
  a Y'shtola seat held Toxic Deluge, won the game itself, and was "out of the game" in the judge's one
  line, killed by a combo the wipe doesn't touch.
- **`--budget work`** for new benches and surveys: games finish and a seed replays. `count` only to
  match older figures. Never compare policies on the wall clock.
- **Read a four-player bench by table, not by game** (`bot:field --rotate`, 2026-12-16): the same deck
  wins all four games of most tables, whoever plays it, so four games are one result. By table, 50
  give about ±4 points and twenty have been six points out. `bot:ab`'s games are the same kind.
  Two builds benched on the same tables can be compared table by table, which is closer still.
- **Bench a deck in more than one seat**: one won 18 of 24 seated first and 12 of 24 seated last.
- **Force the other answer and play both to the end, before building a rule** (2026-12-23). Offer the bot's own search
  only the other choice (the leader alone to attack), and play what it finds and today's answer on over the same
  deals, v2 in every seat. **Then split the result by what today's answer does.** Over 133 attacks the leader was
  5.2 ± 2.7 of win chance better, enough to ship; an old test failed on it, and the split it asked for put all of the
  gain in the 89 that killed the weaker player (10.1 ± 3.7) and a loss in the other 44 (4.5 ± 3.0). A third set, over
  every gap between the two, then said where the rule begins: the kill is right with less than 20 points. Last, play it
  as it will ship: the first two sets had one attack changed and the old bot after it, and a rule that waits can wait
  for ever.
  On in every seat to the end, it held (11.5 ± 4.0). Have the
  positions saved by a run that plays anyway: the re-measure of the upgraded decks left 550.
- **Progress over time**: a head-to-head plays on today's engine, so it can't reach back past the last
  change to the shape of the game's state. 2026-11-16: 50 wins of 158 (31.8%, even 25%) against
  the bot of 2026-11-09.

- **After several changes, judge the lot against where the day began, on the kept tables** (2026-12-20). Each of
  nine changes passed its own judge; `bot:judge --kind priority --base <the day's first commit>` over the eight
  tables of the user's recent games (16 games, 17 minutes) then found three faults none of them had shown: a land
  rule that held outside the turn it was written for, an equipment guard that caught Lightning Greaves, and
  unscored first moves that cost a plan its best line. Read every call against the new build that is a game lost
  or more than 50 points, ask the position on both builds, and switch the night's changes off one at a time in
  `dist` to find which it is.
- **People's turns are the best finder there is** (`games:turns`, the same night): 352 turns over three windows,
  blind agents, about one clear call in six a fault worth fixing, six fixed. Extract only on a build whose
  `dist` nothing else is using.
- **Play the saved turns again before the judge** (2026-12-21): `games:turns -- extract` over every kept game keeps
  about 800 turns, and `again` with `compare` plays them on the changed build in six minutes on ten cores. Same board,
  hand and draws, a count for a clock: a turn the change doesn't touch comes out the same to the last digit, so what
  moved is the change. It found and priced the tapped land, which `bot:judge` over six games would have met once or
  twice. It sees a turn's end by the bot's own score, so it can't judge a change to the weights.
- **Play every saved turn again after the last fix, not each fix's own board** (2026-12-28): seven fixes, each right where it
  was made, between them gave away a win (a better first plan, then followed to its end without another look) and a spell (a
  plan that attacks first kept the mana of its first cast alone). Both showed in three minutes over 301 turns, and mending
  them was worth more than some of the seven.
- **Then look for harm over every kept game** (2026-12-31): `games:turns -- wide REF` takes three turns from each, whoever
  played them, some 2,000, and deals the hidden cards anew from *before* a turn that comes out differently. Rules for a few
  cards move one turn in eighty, too few for the 208 saved ones to show. And `onward` plays the turn itself once, with the
  draws it had: 7CXGM-1 turn 20 read 45 points worse for a card the old bot happened to draw, and 13 dealt anew. That one was
  a fault all the same: Bulk Up, held for the blocks, was kept from Chandra's Ignition in the main phase.
- **Have a big change reviewed by someone who plays boards against it, and survey the whole list it works on**
  (2026-12-31). Every test, the gate and 200 saved turns passed a night's work in which two agents then found seventeen
  faults, most of them played out on a board and four of them won games lost: a rule that trusts a card's words (a
  commander left in the graveyard for a return nobody could pay for), one that looks at what a play finds and not at what it
  costs (Grim Tutor on 3 life). Ask a reviewer for the card and the board, not for an opinion. And the search's 346 most
  popular combos on one board, by both builds, showed at once what neither the tests nor the reviewers had: four combos it
  used to win with and didn't (`.scratch/strength/three/combosurvey.mjs`, two minutes on six processes).
- **A change to the evaluation is judged by the evaluation it replaces** (2026-12-21): `games:turns -- onward REF`
  plays the saved turns on both builds and the ones they play differently on from both ends, two of the player's
  rounds over eight reshuffled deals, by REF's bots and score, as a chance of winning. The creature rates
  (`creature-flow.ts`) changed 12 turns of 799 and came to 6.8 ± 2.8 points each, where five judged games between
  creature decks met one such decision. `bot:judge --score-by-base` keeps the score the same way. Two rounds, since what
  an engine makes isn't there yet after one; and never played on by v1, which leaves the cards it draws in hand.
- **Let the real bot finish the turn a choice is made in, before anyone faster plays on** (2026-12-29). A removal is often one step of the turn's plan, and v1 finishing the turn didn't make the kill it was for: the bots' picks read as no better than chance, and were worth 1.8 ± 0.7 points once their own turn followed. And have the real bots replay what the fast ones call worst, on fresh deals: 35 turns at 12.4 points each came to 5.3 ± 7.8.
- **To set a price, find every time the bots paid it and play each one on both ways** (2026-12-31). Read the play off the
  kept games' inputs (an ability with a `sacrifice` and a target: 128 in 617 games), play each on with it and without it over
  the same twelve deals, and sort by what the evaluation says it cost and brought. Where the sign turns is the price: half
  of what a trade takes. Eight processes, twenty minutes, and no guess. The same test on the bot's own condition takes a rule
  back out, too: Peer into the Abyss on oneself was 12 points worse than the turn without it with up to four cards in hand,
  and 6 better with one or none, the only hand the bot casts it from.
- **A suspect measured once is a suspect** (2026-12-31): of the 98 lowest cards of a week's runs, dealt again on the day's
  build, a dozen were still low, and only three of those were anything the live bot does wrong. Measure again, then watch
  the bot people meet, then make the fix. And save the position before calling a play a misplay: of three creatures a full
  bot fed to Goblin Bombardment in one game, "for" a Birds of Paradise and a Noble Hierarch, one was dying in combat, one
  to the Dictate of Erebos on the stack, and the third set off an opponent's Grave Pact against the other two.
- **A person's line that scores far better by the bot's own count is one the search never found**: sort the saved turns
  by it (34 of 800 were over 15 points) and read the top; no agent needed.

## Evaluation weights

- Set by scenarios and sweeps, not by fitting them to who won: that regression wanted `power` at 2.03,
  and 200 games a value peaked at 0.5. The fit, the weight tuner and the frozen champions both were
  measured against were retired on 2026-12-23; an old bot is benched by its commit (`bot:ab`).
- `bot:fit-scenarios` lists the single weights that flip a wrong scenario and what each breaks. Joint
  fitting overfits a small set of scenarios.
- Add a new feature at weight zero, so earlier results keep their meaning.
- Build a scenario so only the evaluation can see the issue, and check that its setup reaches the question.
- The weights' history is in `evaluate.ts`'s comments and `COMPLETED.md`.

## Tried, and not to be proposed again without new evidence

| Idea | What happened | Record |
|---|---|---|
| A kill passed over for another play, made all the same (2026-12-30) | 19 turns of `bot:kills` with two or three opponents left, the kill's line forced or the bots' own turn, then full bots to the end over ten deals: -6.2 ± 4.1 points of win chance in 178 pairs (by turn, -7.5 ± 6.3), +1.7 ± 5.1 with three left and -21.7 ± 6.3 with two, that on six turns. Nor is the kill `alphaStrike` takes before any other attack is weighed too eager: left out unless it wins, the climb picked the same one on 22 turns of 23 | here |
| Taking less from Black Market Connections than the bots do: the Treasure alone, or it and the card, from the first time it asks to the end of the game (2026-12-30) | From 16 kept moments. Full bots, 64 deals: -4.7 ± 5.6 and -6.2 ± 4.9 points of win chance against their own way, all three while healthy and less as life runs down. Quick bots, 583 deals: +5.0 ± 1.7 and +1.7 ± 1.4, the other way round, as their games always flatter life | here |
| Gamble cast at once, where the bots hold it (cast by one hand in four; 2026-12-30) | From 31 kept moments, full bots, 58 deals: +3.4 ± 6.0. In some deck of one game in ten; ask again with more deals before building anything for it | here |
| The look-ahead playing the rest of our own turn on as v1 in every decision, not only beside a cast payoff (`rollout: "acting"`), 2026-09-28 and again 2026-12-30 with a v1 that casts what is worth most | 26.0% [21.8, 30.6] of 400 games against three seats without it, then; on the 208 saved turns now, 54 played otherwise, -1.4 ± 2.0 points of win chance a round on and -0.4 ± 1.1 two rounds on, for about twice the time a rollout | `docs/plans/bot-effect-knowledge.md` |
| A planned line held to being a way out where the one best move is (`ESCAPES`: the turn ends no longer dead to the swing back; the planner has no such mark, and played Ezuri's Predation for Avacyn, Angel of Hope, dead a turn later), 2026-12-30 | It changed nine of eleven such turns of the full bots' card-strength games; played on two rounds over four deals each, -4.5 ± 9.2 points of win chance (29 pairs). Most of those boards are lost either way, and the lines passed over were often the better ones. The same with the swing back's mark: two turns in 288 games with real decks, one seat dead the next turn and one that won | here |
| Aim removal by salt score or EDHREC rank | Neither sorts the cards that precede big turns. Nothing else read EDHREC's salt scores, so their table and its generator were deleted (2026-12-23) | `bot-next-steps.md` step 7 |
| Aim removal at commanders | 2 better, 4 worse of 12: they come back | same |
| A bonus in the evaluation for what a card was measured to be worth (the user's threat score, as a bonus), 2026-12-29 | Two real bots told, two not, random decks full of the measured cards: 50.0% ± 2.9 of 707 games with the 74 strongest, 50.5% ± 2.6 of 1,059 with all 305 corrected (even is 50). They did take the strong card where the others took the big one: of four players, the other opponents gain two thirds of what a removal takes, and a strong card in hand is cast whatever it scores | `docs/plans/card-strength.md` |
| A threat score for a removal's aim, fitted to what removing each creature was worth (size, cost, kind, whose, tapped, attacked last turn, attacked us), 2026-12-29 | Asked of games it wasn't fitted to, -0.8 to +0.3 points of win chance against the bot's own pick over 376 turns. The most expensive, the commander or the best engine first: 1.6 to 2.6 worse. The whole turn played out after each target: +0.7 ± 2.2 where it differs, hindsight included | `plans/threat-plus-minus.md` |
| Attacks refused as too dangerous, allowed or priced (2026-12-17) | 135 games, the 84 attacks refused as dangerous played on over 16 deals each. Dead on the board as it stands: attacking is 7.4% ± 2.6 of win chance worse (22). Dead only by the cautious count or with growth: +3.3 ± 2.1 in the games it was found in, −2.6 ± 2.9 in fresh ones, −0.2 ± 1.9 together, and worst in a duel. A single refusal that loses the game (Caesar's, Syr Konrad's) is real and is not the rule | `growthPrice`, `openPrice`, both off (deleted 2026-12-24); `bot:regret --against` |
| v1's attack keeping blockers home from a lethal swing back, for v2's own seat in its look-aheads (so a play isn't set up for an attack v2 then refuses) | Of people's 675 turns 20 changed, six better and eight worse, and a win was lost: Isshin's kill over two combats, which the guard kept home. On every seat it failed the gate (opponents holding back made tapping out look safe). The refused attack it was built for was right to make Ormendahl anyway, as a blocker (2026-12-17) | `docs/bot-misplays.md` |
| The deck reading's payoffs moved ahead in the turn plan (`payoffReading`) | 25.0% over 54 full tables, every one with the same winner either way (2026-12-17) | `plans/deck-knowledge-survey.md` |
| A wider swing-back margin from hand, lands or haste | The first two predict nothing; haste judged 2 better, 5 worse | `bot-next-steps.md`, `crackbackHaste` |
| A flat reserve for cheap removal | Still fired at a wall, and held from the table's only creature | here |
| A higher removal floor, to have the bots cast less removal | From a Grizzly Bears to a 4/4 for five it changed what removal hits and nothing else: as many spells a seat, as early, 93% of them the only one in hand. A held spell goes at the next thing over the floor, and there nearly always is one. Worth having for the aim; not a way to make them wait | `plans/removal-policy-review.md` |
| An instant's wait for its moment decided by what the creature is worth in all (wait under 24) | Sheoldred, the Apocalypse waited a round and a vanilla 12/12 died at once: body and engine want opposite answers. Decided by `engineScore` alone now (an engine dies at once, a body waits to be pointed at us) | same |
| Twice the engine credit against the removal floor, so a card a round clears it on any body | The 18 casts in 100 games that cleared it only for that were each followed within two rounds by something far bigger with no removal left; three were at a two-mana commander on the caster's second turn | same |
| Our own attack searched for real in the rollouts of a decision that offers an attack setup (`rolloutAttacks: "v2-for-setups"`) | 18 games, 45 decisions changed: 14 better, 18 worse, 13 even, and one win given up. It does find the setup it was built for (Rogue's Passage on an attacker the reach blockers stop) | `plans/bot-next-steps.md` 1c |
| A goldfish playout for mulligans | No better early game; kept one-landers | here |
| A mulligan rule fitted to the user's ratings | Agreed more (78% to 84%), but played fewer cards for no faster start | here |
| A commander the hand's own mana reaches counted among an opening hand's plays | It keeps 200 sevens of 6,156 that the rule throws back for the free mulligan (the kept games' 377 tables). Each played both ways from the same deal: no better after the fourth turn (score -1.5 ± 3.1) or the sixth (+3.3 ± 9.1), 0.7 to 0.9 fewer spells cast and 1.0 to 1.7 less mana spent, with 0.4 more land by the sixth. The mulligan arm kept 6.4 cards on average (2026-12-19) | `bot-misplays.md` |
| A draw engine worth less to a hand with no room (`drawGlut`: the cards a round the hand would discard, at a card's weight) | 12 games: 9 decisions changed, one better and seven worse, net -110.6 points. It moved Rhystic Study behind Ghostly Prison with seven cards in hand. The misplay it was built for (King T'Challa before Herald's Horn) was the trigger's rate, which the kept games settled (2026-12-19) | `bot-misplays.md` |
| The mana an attack makes (Old Gnawbone's Treasures) credited in the attack climb's own scores, by what the second main phase casts with it | Against v1's blocks the credit is a windfall to chase: v1 lets a hit through that the real seat chumps for what it pays. A seat split four attackers that were a kill for a hit that was then blocked, 61 points worse; 8 of 183 attacks changed, 3 better and 4 worse. The credit counts only against the defenders' own block search now, to move a stoppable attacker to a player who can't block it (2026-12-19) | `bot-misplays.md` |

| Weights moved toward what things measured as worth (life up, engines, creatures and removal down) | 27.1% ± 4.3, then 23.4% ± 5.8, even 25; broke 6-11 gate positions | `plans/bot-card-census.md`, "What things are worth" |
| Opponents' life past 40 counted as little as ours past 30 | Two benches leant the wrong way with it in; taken out | here |
| Every land drop left to the search, so that what should come before the land can | Of twelve turns with Tifa Lockhart six changed, three for the worse (2026-12-22). Asked for any landfall permanent (`beforeTheLand`), one turn got 21 points worse and none better; it is asked for those that double something | here |
| A move worth only what it opens (an untap, haste) kept as a first move whatever it scores (`enablers`) | It took the simulations the beam needed: the turn it was for went from -29 to -61. Gone on from outside the beam (`TurnPlanHooks.opens`) it came to -18 (2026-12-22) | here |
| One way of making each move tried before the second way of any, under a clock | 7 of 52 turns changed, two of them clearly worse (2026-12-22) | here |
| Eternal Witness's and Regrowth's card played out as a tutor's is | The search already took the wipe, the land, the removal | here |
| Under a cast payoff, the plan's best lines played on as the one-move answer was, and compared on that scale (`linesPlayedOn`) | By the bot's own score the older way was 6 to 11 points behind in four decisions of one game. Judged alone (2026-12-22, base self) and each disagreement played on over eight deals, thirteen came out level and one 46 ± 15 points against it: the score that called it better is the one being changed | here |
| More thinking time, or a much wider turn plan | 1,419 moments of the kept games from turn 12 on, asked again (2026-12-22). Six times the time changes 7 of 725 main-phase answers, 0.03 points each; eight starts, six moves deep and 2,000 simulations against 3, 5 and 48 change 15 of 347, 0.18 points each. At a third of a second (a slow laptop) it is 0.35 points, half of it a move never reached. The search finds nearly all its own evaluation can see: look for what the look-aheads can't show instead (`bot/open-kill.ts`). **Again on 2026-12-28**, whole turns of today's bot at the live clock: of 100 plans 70 ran out of moves by themselves, 24 stopped at the 48 simulations and two at the depth. Nine plays deep, six lines wide and 240 simulations changed 56 of 703 kept turns: 1.9 ± 1.0 points of win chance better on the first half, 1.4 ± 1.6 worse on the second, 0.3 ± 1.0 together over 389 playouts, for 28% more thinking | here |
| An attack tax paid before anything is cast, where every opponent left has one (2026-12-22) | The 39 kept turns like it, the seat's whole game played on both ways over the same deals. Always: 25 wins against 27 of 46, since most such attacks are blocked. Only where what the mana sends kills someone within five turns: 30 against 30 of 37, 7 lost either way, the wins two or three turns sooner | here |
| Removal that knows what hurts our own deck (Winter Moon, Torpor Orb, Rest in Peace, Sheoldred, the Apocalypse) | An opponent has such a permanent out on 1,882 of the kept games' 13,830 turns, but only 65 removals in 564 games could have hit one: 26 did, and most of the rest went at something bigger. About ten were poor (2026-12-22) | here |
| Fewer attackers at a planeswalker | v2 sent one it didn't need in 1 of 156 kept attacks asked again, with a blocker allowed for each creature that could block (2026-12-22). v1 did in 31 of 271, and its look-aheads with it: that is fixed (`sentAtPermanents`) | here |
| A blocker kept home by the monarch, whose attack leaves none | 11 of 1,236 kept attacks asked again; played on both ways, the bot's own attack won 11 deals of 15 and the best blocker kept home 5 (2026-12-22) | here |
| No attack into a blocker that kills for nothing while another player is open | 9 of the same 1,236, most of them 1/1 tokens (menace and double strike look like more of them until they are counted) | here |
| Working things out ahead to save the bots time (2026-12-22) | Time is no longer what they lack: the kept games record how each live decision was reached, and since 2026-12-15 the clock cut 0 to 4% of a browser's searches, where it had cut 4 to 24% in most. What is read off a card is already kept with its definition, and every deck's combos come from a table. What did pay was one value worked out once a pass inside the engine: profile the slowest kept turns, not the average one (`COMPLETED.md`, "A wide board with a permanent that grants an ability") | here |
| A cache of playouts | 5 and 8% of two games' simulating repeated a rollout already made in the decision or earlier in the turn | here |
| A tutor playing thirty of its finds on to the end of the turn, for six | 43 of 186 searches find another card, 3.4 points better by the bot's score; 21 of them played on, 10 ± 11 points of win chance worse (5 better, 8 worse) | here |
| v1's blocks in the look-aheads replaced by the ones the sums pick | The sums' pick is 4.0 points short of the best block where v1's is 10.5, but people block as v1 does: of 166 blocks people declared, v1 makes the same one 66% of the time, the sums and v2 61% | here |
| With two opponents left, the one behind counted for less the further behind it is: its board, a removal at it, its death (`raceSpan`) | 12% of 913 attacks changed, and 111 of those played on came to +1.3 ± 2.1 of win chance (2026-12-23). A kill was still taken before any other attack was looked at, and that is where the gain was (`atTheLeader`) | here |
| The death of the weaker of two opponents counted for less the further behind it is (`killSpan`, e times less for each 40 points). It is 60 to 80 points now whatever the leader has; fitted to who won 197 kept games, 26 at a level table, 11 with the leader 40 ahead and 3 with 100 | 5 of 296 whole turns came out otherwise, so the price is the attack's business, and the attack has its own rule (`atTheLeader`; 2026-12-23) | here |
| No attack, for one at the weaker of two opponents with the other 50 points ahead | 0.1 ± 2.7 over 75 attacks: they are worth nothing, and cost nothing (2026-12-23) | here |
| Fewer attacks in rounds 3 to 9, with three opponents in: bots piloting players' own decks sent twice the attackers people did in rounds 4 to 7 | Sending nobody was 3.9 ± 2.8 of win chance worse at 234 attacks of kept games that killed nobody, played on to the end (2026-12-23) | here |
| The same wait with three opponents left: a kill on one of them, for an attack at a leader 30 points or more ahead | 3.2 ± 3.2 of win chance better at 49 kills of kept games, 0.9 ± 2.6 over 91 at every gap, seven deals each; 9 ± 6 when one deal and a half was in (2026-12-23). The gate's "sends the kill what it needs" went with it: a commander's last hit is one attacker's work | here |
| The attack at the leader, for one at the weaker that doesn't kill them | 44 attacks of fresh games, 4.5 ± 3.0 worse; 22 of kept ones, 2.9 ± 4.2 better (2026-12-23) | here |
| The whole attack at the leader, where it went mostly there already | 62 attacks, 3 ± 3 worse (2026-12-23) | here |
| Two attackers at once where the attack climb sends nobody | Nearly all of the quarter point an attack leaves by the climb's own score, and the defenders' own blocks refuse most of them | here |
| The certain kill on the weaker of two, over the attack at the leader | 55 kept positions where the rule turned it down, to the end: 15.6 ± 4.4 worse; where the leader's attack is feeble, -1.4 ± 8.8 (2026-12-24) | `docs/bot-misplays.md`, evening |
| All attackers at a player on 12 or less who must chump | 11 positions, -0.5 ± 4.9 (2026-12-24) | same |
| A commander kept out of a block it dies in at a healthy life total | 49 positions, 0.4 ± 1.4 (2026-12-24) | same |
| An extra combat an opponent has to pay for (Najeela, the Blade-Blossom's five mana) counted in what could kill us next turn, as a free one is | An attack that killed a player with no creatures was struck out as unsafe: 31 ± 5 points of win chance worse over 16 deals (4H47Q-4 turn 17), and level on the other turn it changed. Only combats that come with the attack are counted there now; the evaluation counts both (2026-12-28) | `throughInATurn` in `bot/combat-math.ts` |
| The biggest creature card in the graveyard counted for Feldon of the Third Path, discards that pick it, and a plan that goes on from the discard to the copy | With him out, the library's biggest creature put into the graveyard was worth 6.4 ± 2.1 points two turns on (25 kept turns), 0.55 a point of size. But counted at 0.4 it changed 11 of 91 of his turns for -1.1 ± 1.0 of win chance: it cast him over better cards. At nothing, the discards and the plan changed no turn at all. What the people gained by was copying It That Betrays at once, which the evaluation rates 8 to 9 points too low: damage and permanents taken from a player who isn't the leader (2026-12-28) | `docs/bot-misplays.md`, number 14 |
| A kill credited with all the player had whatever makes it, as a spell aimed at them or a wipe is (`outcomeAimed`) | It is why a wipe that killed a player scored 55 over two cheap spells that did (CHU9L-1 turn 32). Over 1,406 kept turns ten change, for -4.8 ± 4.5 points of win chance each over eight deals, one 41 worse (2026-12-28). Only a kill made of the cards in hand is weighed so (`castToFinish`) | `docs/bot-misplays.md` |
| Imagined defenders that chump whenever the hit costs more than the creature, not only when it kills | Far closer to the real blocks: attacks flattered by three points or more fell from 31 to 13 of 217. It changed 53 of 1,105 turns, 40 points better on one (S9HYT-1 turn 22) and 15 to 20 worse on several, for -0.3 ± 1.8 of win chance a turn over eight deals each (2026-12-28) | `docs/bot-misplays.md`, the older games |
| Imagined defenders that gang up three or more on an attacker, or put a second chump before a trampler | None of the four turns it was meant for changed, and the imagined blocks came no closer (2026-12-28) | same |
| Finishing the combos that need an outlet (infinite mana, enters, storm, and a second card to win with it) | **The ones that make mana are built since** (2026-12-31, `plans/combo-lines.md`, "Mana without end"): in people's own games they are as rare as this says, but the average decks of the most played commanders are built on them. The rest is as it was. Next to never up. 661 kept games replayed on one build (2026-12-28; 256 stop early where the engine has changed, so 80% of the inputs): 661 of 2,425 decks hold such a combo, but of 13,055 bot turns 37 had every piece and the mana for them, in 18 games. The loop runs on 11 of those, in 6 games; in nearly all the rest a piece had just been cast and couldn't tap, or it made too little mana. Today's bot wins on 4 of the 11 and puts two players out on a fifth. Four are one game, against a last opponent behind Sphere of Safety, Windborn Muse and Blind Obedience, where v2 doesn't win with 60 red floating either. **The last two are the one chance missed**, in one game the seat lost: Smothering Tithe, Underworld Breach and Wheel of Fortune, a loop the search doesn't find; its Wheels cast by hand leave a hundred Treasures and most of the library drawn, and v2 handed that after three or six Wheels doesn't win with it. The 80 boards of `bot:combos -- --rest` are set up by hand, and its 1 win of 80 says nothing of games. Ask again if people's decks change (`.scratch/probe/rest-count.mjs`, main PC) | `plans/bot-card-census.md`, "Leads" |

The mulligan work (2026-11-28) has its patches in `.scratch/mulligan-experiments` on the main PC. Judge
a mulligan by the seat's position after its 4th and 6th turns, both arms from the same deal; whole games
are too noisy. The ratings are one average player's view: good for finding clear misfits, not a target.

## Reading kept games in bulk

For a batch of live games (35 were read on 2026-11-22):

- A record replays exactly only on its own build. Make a worktree per build, with a `node_modules` of
  junctions to the main checkout's entries except `engine`, `protocol`, `server` and `client`, which
  must point at the worktree's own. Builds with the same `engine/src` can share one. When only bot
  commits lie between, `game:replay <file> --log` on today's build gives the right log.
- Give each reader 3-4 condensed logs from one table. Check every headline claim on the engine.
- The probes in `.scratch/probe/kept/` (main PC only) ask today's bot at any kept game's turn:
  `ask.mjs`, `force.mjs`, `simc.mjs`, `mkcap.mjs`, and `ann.mjs` to search the logs.
- **A rate the evaluation assumes can be counted** (2026-12-19, the user: "use logs from previous games for this").
  Replay every record (`replayRecord`, about ten minutes for 544 games) and count the event: a second card drawn
  in a turn came on 17% of turns, where a guess of a half had stood and would have left the misplay in place. Say
  how many games and turns, and people's rate beside the bots'.
- **A mulligan rule is judged on the kept games' own tables** (2026-12-19). Deal the four decks of every
  different table in `games/` on fresh seeds, take the sevens the old rule and the new answer differently, and
  play each twice on the work clock, v2 at every seat, the seat's first answer forced each way; read its own
  position after its fourth and sixth turns (score, lands, mana on the board, spells cast). 200 deals take about
  half an hour at six workers. The script was `.scratch/probe/mulligan-arms.mjs` (main PC).
- **After changing how a kind of card is read, list every card whose reading moved** (the pool through
  `engineScore` on the old `dist` and the new). The first cut of "a look that may put a card in hand" raised 143
  cards, a planeswalker's last ability and "put all land cards" at three a round among them; 89 after narrowing.

## Running them

- One heavy bot job at a time, and nothing rebuilt under it: every game process loads `engine/dist`.
- **A tool asks the seat for its answer before it reads the board.** On the work clock a seat's thinking is the
  engine's own work counted, and what a tool worked out first (`view.legalActions()`, a combat read) the seat finds
  done: it thinks longer, and the game is no longer the one another tool plays. Three screens did, and a loss
  wouldn't replay in `bot:watch` (2026-12-19). After the answer is safe: the action's dispatch clears what was read.
  When a record won't replay, play the pod in both tools and compare the turn it ends on before anything else.
- Captures: read the "live:" line in `bot:captures` before reasoning about one that won't reproduce.

**`bot:field --rotate`'s seconds a seat don't compare two builds** (2026-12-16): the tested side, one seat
against three, reads a third slower whatever it changed (41 against 30 s, then 28 against 21, where
`bot:speed` on each build alone had them even). Time a change with `bot:speed --dist`.
