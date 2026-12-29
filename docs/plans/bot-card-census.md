# What the bots never use: the card census, what things are worth, and the decks they lose with

Status: **in progress** (2026-12-16). The work of one night, all of it on by default and held by
tests or gate scenarios; what it found and left is in "Leads, not built". The tools are
`bot:census`, `bot:combos`, `bot:field` and `bot:price` (`engine/CLAUDE.md`).

## The question

A player brings any deck, and a bot has to play it. `deck-knowledge-survey.md` asked whether a bot
understands a strange deck's plan and found that most of what it gets wrong is play any deck would
show. This asks the question a card at a time, where it can be counted: **is there anything a bot
never does, whatever the board?** A card it can't see the use of is dead in every deck that runs it.

Three ways of looking, each of which found what the others couldn't:

1. **The card census.** Every card of the 8,000 most played put in a bot's hand on three fair
   boards with the mana for it, and every activated ability of the 6,000 most played put on its
   battlefield.
2. **The combo census.** Every Commander Spellbook combo in a hundred average decks, assembled at a
   table of four.
3. **The decks it wins least with.** A hundred EDHREC average decks ranked by win share over the
   night's tables, and the bottom of the list watched. Commanders that win real games stood there:
   Kinnan, Sisay, Animar, Kenrith.

## What the card census found

Of 8,000 cards 262 could be cast and never were, and 546 of the 1,921 abilities offered were never
used, most of them rightly. At the end of the night it was 221 cards: 47 now cast, six that no longer
were (Summoner's Pact, whose bill is now counted, and looting among them, below). What was wrong, and
is built:

| Never done | Why | Now |
|---|---|---|
| An extra turn taken (Time Warp, Expropriate) | A rollout ends as the next turn begins, so the turn was worth nothing | `extraTurns` (`features.ts`): a card, the mana again and an attack, off the board it is taken on |
| An impulse draw (Jeska's Will, Light Up the Stage) | Cards exiled with leave to play them counted for nothing | `cardsInReach`: each as a share of a card by how long it lasts, and a rollout plays the ones that end this turn |
| A Class levelled | Nothing read the level | `CLASS_LEVEL` a level |
| A tutor that costs something (Grim Tutor, Gamble) | It was priced within half a point of what it finds | `TUTOR_CONVERT` |
| Reanimation at a small graveyard, X spells with little mana, Mockingbird | Hold-for-value floors out of reach of the card | Floors capped by what the card can do |
| Mill | No plan to mill was ever read | `deck-plan.ts`, below |
| Entomb and Buried Alive | A Reanimate in hand was a card like any other whatever lay in the graveyards | `returnQuality` (`hand-worth.ts`): worth the best creature it could bring back |

**A tutor found the dearest creature**, whatever the board asked. `find-card.ts` plays each card a
search offers on the board our next turn finds, and takes the one whose board scores best: the wipe
at a table of Dragons, the fog that lives through the swing, a card that wins this turn. A land
found waits behind one in hand; with none to play it comes first.

**A fetch found the land with the most colours**, tapped or not, with Farseek in hand and no green.
`landsToFind` asks which land casts something this turn first.

**`deck-plan.ts` reads a plan off the decklist** where the list shows one: a deck that mills the
table (opponents' libraries are worth taking) or fills its own graveyard (its own are). Twelve of
210 decks show one, Sultai Arisen among them, whose plan had been written by hand. Only the seat
that plays the deck reads it.

## What losing decks showed

- **Pact of Negation lost its own caster the game.** Its bill, {3}{U}{U} at the next upkeep, lies
  past everything a rollout looks at, so it read as a free counterspell: a Kinnan deck on one land
  countered a two-drop's removal with it on turn four and was out on turn five. `next-upkeep.ts`
  plays our next upkeep out with the engine wherever something could lose us the game there (a
  Pact, Demonic Pact, Archfiend of the Dross, Glorious End), and a seat that would lose counts as
  out. The card is the 373rd most played.
- **An infinite loop stopped at the first opponent out.** Below, "Combos".
- **Everflowing Chalice was cast for nothing on turn one**, a mana rock with no counters that made
  no mana all game. `live-mana.ts` reads mana that counts something off the board: a Chalice its
  counters, Priest of Titania the Elves, Gaea's Cradle our creatures.
- **The turn's draw went last.** A plan can't know what it draws, so Divination before or after Air
  Elemental scored the same and the bigger play went first. The draw is moved to the front when the
  line scores no worse.
- **A mana rock and a tutor never began a turn's plan**, being small on their own: `planTurn` keeps
  up to two such first moves beside its beam, and may play the card a line's own search finds.
- **A free "may" was always declined in a rollout** where the engine asks a player other than by a
  plain mode (`each-player-may`, 401 cards): v1 was shown an empty effect. All six cards Edric offered
  in a fifty-game survey were turned down, and Arixmethes was never woken. `offeredToEach` reads the
  offer off the card.
- Most of what was read in fifteen hundred lines of these games was sound play. The decks are at the
  bottom mainly because the hundred average decks are lists, not tuned ones, and a deck that gains
  life every turn (Oloro, 74%) wins at a table of bots that attack.

## Combos

Of a hundred average decks, 32 hold a combo that wins by itself and 43 one that needs an outlet. A
live room gives its bots the whole Spellbook table; the benches didn't, so the decks there had never
been seen with theirs (`scripts/combo-table.mjs`, used by the new tools and `bot:watch`).

Each of the 103 that win, on the same board at a table of four (`bot:combos`), before the night and
after:

| | Before | After |
|---|---|---|
| Won on the turn it was assembled | 29 | 37 |
| Won within the next round | 11 | 14 |
| Not won in five turns | 63 | 52 |
| A line found by the search | 21 | 34 |

Fourteen were gained and three lost. Of the 52, a couple of dozen can't win alone at a table of four:
they kill one player (Beacon of Immortality, Tifa Lockhart, Peer into the Abyss).

What was wrong in `combo-lines.ts`, each fixed:

- **It stopped at one.** A loop was repeated until an opponent was out, and the bot looks for a line
  once a turn: Dualcaster Mage made sixteen hasty copies of itself and killed one player of three.
  It now doubles on for as long as that puts out more.
- **Depth first.** The first move tried for Warren Soultrader, Gravecrawler and Blood Artist
  sacrificed Blood Artist, and all 600 moves went on what was left. The search now goes on from the
  position nearest to one its line has been through, at the least cost: letting the stack resolve is
  free, an activation on top of our own is dear, and so is damage aimed at ourselves. It remembers
  positions, and the combos ready take turns. That loop takes 27 moves.
- **A land tapped read as no loop.** The payer taps a Swamp before it spends the Treasure the loop
  has just made. A token that makes mana counts with the untapped lands.
- **"One mana of any color" was white.** The colours are those the pieces are paid with.
- **A "may" was answered one way.** The search tries the others after v1's.
- **A loop that draws was dropped at its first draw**, the real card not being the one the copy dealt.
  Our hand is no longer part of the board a step is checked against.
- **The spells were cast apart.** With Twinflame and Dualcaster Mage in hand and one land to go, the
  bot cast the Mage for its body. `combo-worth.ts` gives a combo with every piece ready twelve
  points by the share that is in place, squared, to the seat that owns it alone.

## What things are worth

`bot:price`: 384 positions from rounds 3, 5 and 7 of average-deck games, one seat given one thing,
both versions played out by the same light bots from the same two shuffles. Win chance gained, ± its
95% error, beside the points the evaluation gave the same thing:

| Given | Win chance | Points | Per point |
|---|---|---|---|
| 30 life | +18.9 ± 4.1 | 10.3 | 1.84 |
| Each opponent loses 10 life | +12.1 ± 4.2 | 8.2 | 1.47 |
| Three lands | +14.2 ± 4.8 | 20.5 | 0.70 |
| Three cards | +4.5 ± 4.4 | 6.8 | 0.66 |
| A trailing opponent's three best creatures die | +2.7 ± 2.8 | 4.5 | 0.61 |
| Three 3/3s | +10.3 ± 4.1 | 23.9 | 0.43 |
| Three 3/3s, and three with flying (2026-12-23, 293 other positions) | +7.0 ± 3.5 and +8.5 ± 3.8 | 23.9 and 28.3 | 0.29 and 0.30 |
| Each opponent's best creature dies | +6.7 ± 4.2 | 17.8 | 0.38 |
| The leader's three best creatures die | +6.3 ± 4.1 | 18.6 | 0.34 |
| Two Phyrexian Arenas | +2.2 ± 4.4 | 15.9 | 0.14 |
| Two extra turns | +23.2 ± 5.5 | 0 then | |

So life, either side's, is scored low beside everything else, and a permanent that draws a card a
turn is scored several times what it brings in games that last eight rounds. **The weights were not
moved for it.** Two vectors leaning the way the table says were benched: one read 27.1% ± 4.3 over
45 tables (even 25), the other 23.4% ± 5.8 over 32, and each broke six to eleven gate positions, the
user's calls about early removal and small tokens among them. The light bots that played the
positions out attack more than they build, which flatters life. Only `extraTurns` (1.5) took its
number from here.

**A kill, by who is left** (2026-12-22; 442 positions from rounds 5, 7 and 9, in win chance ± its 95%
error, the evaluation's points after it):

| Given | Three opponents left (327) | Two left (84) |
|---|---|---|
| The weakest of them out | +3.3 ± 3.4, 34 | +16.7 ± 8.5, 42 |
| The leader out | +17.6 ± 4.4, 70 | +22.0 ± 8.5, 98 (the median: it wins some outright) |
| Twelve 2/2s | +16.4 ± 4.2, 72 | +14.0 ± 8.1, 72 |
| Six 2/2s | +6.3 ± 3.6, 36 | +6.3 ± 6.5, 36 |
| Three lands | +7.2 ± 3.4, 15 | +11.9 ± 6.9, 10 |

A wide board is priced as the leader's death is, about a fifth of a point of win chance each, and its
price doesn't grow faster than its worth. The kill that leaves one opponent was the one out of line,
at half its worth: it counts as two and a half now (`LEAVES_ONE` in `evaluate.ts`). Lands come out
cheap beside bodies again, as above.

## What the benches say

One seat on the new build against three on the night's first, average decks at four, read by full
table (`bot:field --rotate`):

| Build | Tables | Win share (even 25) |
|---|---|---|
| The card census's fixes alone | 50 | 25.5% ± 2.6 |
| With the tutors, fetches, plans and the planner's changes | 60 | 23.9% ± 4.1 |
| With the Pacts and the combos | 60, others | 23.6% ± 3.8 |
| With live mana, drawing first, and opponents' life counted in full again | the second row's 60 | 26.0% ± 4.4 |
| The night's last build | the third row's 60 | 24.2% ± 3.7 |

The fourth row against the second, table by table: +2.2 ± 3.1, eight better, five worse, 47 the same;
the last against the third, +0.5 ± 2.6, six better, six worse.
Between them the discount on an opponent's life past 40 came out: it had gone in that night to keep
Swords to Plowshares from paying for its own life gain, and both benches with it in leant the wrong
way.

**No change the benches can see in how often the bots win**, and none was likely: what was fixed comes
up in a few games each, and the same deck wins all four games of most tables whoever plays it. What has changed is
what a player sees a bot do with the cards above.

## A second look at what is never cast (2026-12-16)

221 of the 8,000 were left, and the question was which the bots refuse and which had nothing to do. Four
checks, each cheaper to trust than the one before:

1. **A fourth board, `rich`** (`--board rich`): a graveyard of every type, tokens, tribes, an Equipment, the
   commander out, spells too dear for the turn. 74 of the 256 not cast (the 221 and 35 that were never
   castable) are cast there.
2. **The pool past rank 8,000**: the next 6,307 cards on all four boards, 127 castable and never cast, 2%,
   nearly all narrow. Stopped there of 23,660.
3. **A board made for the card**: rituals, Entomb, suspend and copy-the-next-spell cards are all cast once
   there is something to use them for. What still isn't is `scripts/probes/unplayed-cards.mjs`.
4. **92 whole games of average decks** (`bot:field`): 375 cards castable at some point and never cast, nearly
   all seen once or twice beside something better. Of the fifteen leaders tried on a board of their own, two
   weren't cast: Distant Melody, the most held of all (24 times over five seats), and Grab the Prize (a near
   tie, -0.4).

| Refused | Why | Now |
|---|---|---|
| Teferi's Protection, Clever Concealment, unless the wipe came from the player right before us | A rollout ends before our untap, and what is phased out was lost | `withPhasedBackIn` (`evaluate.ts`): it counts as on the battlefield |
| Scapeshift, Famished Worldsire, Reprocess | The stand-in gives up no land, and the search compared none and all | `spareLands` (`controller.ts`), `how-many.ts` for the counts between, and a land past the eleventh at half (`SPARE_LAND`) |
| Distant Melody, Kindred Summons; Crippling Fear naming Bear | The type named was the commonest in the library and on every board | Our own board's, for a spell, and the search weighs the suggestions |
| Painful Truths, Bring to Light | Paid with whatever colours came first | `planColorfulPayment` (`mana-payment.ts`), for players' auto-pay too |
| Vision of Love, Highway Robbery | A choice inside a "may" read as nothing, and the first mode was taken with nothing to give | `modal` and `givesUpNothing` (`effect-worth.ts`) |
| Dina's Guidance | Every card offered was picked, and picking meant the graveyard | The hand |
| Mishra's Bauble | In play it was worth what it was in hand | `cash-in.ts` |
| Minds Aglow, Collective Voyage | The stand-in paid nothing | It pays; at four players the search still holds them, three opponents' cards being worth more than ours |

Benched against the build before (`bot:field --rotate`, 54 full tables): 27.8% ± 2.5, even 25.

Left, in `docs/bot-gaps.md`: a gift to an opponent (Akroan Horse), untap spells as mana (Early Harvest; built 2026-12-17), and
a draw that isn't played. Most of these were the look-ahead's stand-in answering a question badly, so the
search only ever saw the card do nothing. **Held by judgement, not by fault**: one-for-one discard at four
players (Thoughtseize, Duress: our card against one of three opponents'), mill without a plan for it,
symmetrical draw, extra turns that lose the game.

## The abilities never used (2026-12-16)

546 of 1,921 were never used on the first night. The 504 cards they are on were surveyed again on all four
boards, 379 of them before it was stopped: of
416 abilities unused then, 160 are used now, by the fixes of the day between and the fourth board. Then 106 abilities were each given a board where using
them is plainly right, two turns at four players (the census's own boards now untap what enters tapped):
most were used, some for the fixes of the day before. What wasn't, and is fixed:

| Never used | Why | Now |
|---|---|---|
| Crystal Ball, Castle Vantress, Sensei's Divining Top, any look at the next cards | Which cards they are is a guess no line may count on, so a look came to exactly 0, and a tie is passed | `looksWorth` (`features.ts`): 0.12 of a card each, up to three, less what is known or drawn since |
| Mind Stone, Commander's Sphere, Hedron Archive beside thirteen lands | A mana source is worth the same however many there are | From the eleventh land on such a rock counts at 0.3 (`cashesInRock`) |
| Lair of the Hydra | Only its largest X was offered, which taps the land itself | One less is offered first (`relevant-x.ts`) |
| "You may … When you do, …" (288 cards; Grist's −2) | What follows read as nothing, so a look-ahead turned it down | `reflexive-trigger` in `effect-worth.ts`, `ifWeDo` in `controller.ts` |

**Not refusals, read one by one**: most of what is left beats passing and loses to another ability of the
same planeswalker, or has nothing to do on the boards (an untapper with nothing to untap, hexproof taken
from nobody). Left: long projects on idle mana (Dark Depths; built 2026-12-17), a tutor to the top of the library that costs
a permanent (Sterling Grove), and one ability setting up another (Arcane Lighthouse, then Murder).

## Leads, not built

- ~~Combos that need an outlet~~ (infinite mana, 43 decks): counted over the kept games on 2026-12-28 and
  not worth building. A bot had a loop it could run on 11 turns of 13,055, and
  one game held a chance it missed (`docs/bot-methods.md`, "Tried").
- **The combo census's misses**: Nim Deathmantle with Ashnod's Altar (two sacrifices held on the
  stack), Tifa Lockhart's land drop before Scale Up, Sensei's Divining Top loops.
- **Looting is worth little more than a tie.** Faithless Looting is cast with spare lands to throw away
  since the last change of the night (`LOOTS`, `hand-worth.ts`: between a surplus land and an average
  card), and held with an empty hand as the gate asks. Careful Study and Frantic Search still stay in
  hand there: nothing reads what the choice of the best of four is worth.
- **Ad Nauseam is never cast**: v1 answers "repeat this process?" no in every rollout.
- **A batch of one ability outbids a cheap spell**: five +1/+1 counters from Kenrith were one
  candidate worth more than Reckless Impulse, which stayed in hand for three turns.
- **Opponents' boards against their life**: `theirBoard` and `theirLife` weigh the two apart from our
  own (1 and 1 today), to test what the table above says about removal. At 0.7 and 1.3 the gate
  loses six positions, the early-removal calls among them.
