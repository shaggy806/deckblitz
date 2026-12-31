# Bots that know what their cards do (v2 on an effect-aware base)

Status: **in progress** (2026-09-26; every step below had landed by 2026-09-27, and what remains is the tuning in BACKLOG's Bots section). Decided after a fresh analysis of all three bots and a
survey of other card-game AIs: keep improving **v2** (`EvalBotController`, what live rooms seat),
give it the one layer every successful MTG AI has and ours doesn't — knowledge of which side of
the table each effect belongs on — and retire v3. This is not a new search. The search, the
evaluation, the combat builder, the gauntlet and the scenario gate all stay.

**The gauntlet was retired on 2026-12-23**, at the user's word, with the weight tuner and the fit
whose vectors it judged. The weights are set by scenarios and sweeps, not by fitting, so no run of
any of them is on record since early October, and every new weight still had to be written into the
gauntlet's eleven frozen vectors. An older bot is benched by its commit now (`bot:ab`,
`bot:judge --base`). The rest stays.

## What was measured

An instrumented self-play harness counted what the bots actually do, window by window: 40
four-player all-v2 games at the live 300 ms budget (`timeBudgetMs: 300`), 40 all-v1 games, a few
constructed positions, and four-player benches. Precon decks, Commander rules, mulligans on.

| | v2 (seated) | v1 |
|---|---|---|
| Targeted picks aimed at the wrong side (harm at its own side, help at an opponent's) | 11% (105 of 939; 77 had a right-side option) | 22% (173 of 783) |
| Targeted offers with more legal target combinations than v2's 8-combination cap | 27% (1,629 of 6,098) | — |
| Bot CPU spent where passing was the only move it would consider | 34% | — |
| Searches over the 300 ms budget (priority / attack-block / other decisions) | 7% / 15% / 10%, max 640 ms | — |
| Own turns ending with a castable spell unplayed that v1 would have cast | 7.4% | — |

Roughly a third of v2's wrong-side picks are the classifier being wrong (Brash Taunter fighting
its own creature is a real combo; exiling a card from your own graveyard is harmless). The rest
are visible blunders, about 1.5 per four-player game: Generous Gift and Beast Within on its own
lands, Garruk Wildspeaker untapping opponents' lands, Drakuseth's attack trigger hitting its own
side, +1/+1 counters on opponents' creatures, Absorb countering its own spell.

### Three causes, all in parts every bot shares

1. **v1 takes the first legal target.** `legalTargets` lists the players in turn order, then the
   battlefield oldest-first, so the first option is often the bot itself or its own oldest
   permanent. v1 pacified its own creature on every test board, Murdered its own Grizzly Bears,
   Beast Withined its own Forest, and cast Negate, Sinister Sabotage and Absorb on its own spells
   (any spell on the stack is a legal target, and v1 casts the dearest affordable spell). v1 is
   v2's fallback, the first candidate v2 scores, the blocker in every combat simulation, the
   inherited answer to every decision v2 searches, and v3's entire rollout policy.
2. **v2 only ever looks at the first 8 target combinations, in that same order**
   (`MAX_TARGET_COMBOS` in `bot/candidates.ts`; decisions stop after 12 rollouts). On a turn-3
   four-player board, Beast Within and Generous Gift had 16 legal targets and the real threat —
   the newest permanent — was number 16. The 8 v2 could see were all lands, so it passed. Late in
   a game those 8 are still the oldest lands, and trading your own spare land for a 3/3 scores as
   a gain, which is where the own-land Generous Gifts came from.
3. **The evaluation doesn't price "can't attack or block".** `power`, `toughness` and
   `evasivePower` count a pacified creature in full; only `untappedCreatures` notices it can't
   block. Pacifism on the bot's own tapped creature scored *better* than not casting it (−7.5
   against −8.5), and only 0.5 below pacifying the opponent's 6/4. Where the evaluation can't tell
   two targets apart, the tie goes to v1's pick. This is the Aura report in BACKLOG
   ("Hand-labelled target polarity").

### A prototype says the fix is worth more than any weight ever was

A 100-line polarity-aware patch over v1 — hurt the opponents' most valuable permanent, help our
own best, never cast something whose only legal targets are on the wrong side — cut v1's
wrong-side picks from 22% to 1% (the remainder all classifier false positives) and benched
**32.8% [28.3, 37.5] against three plain v1s at four players** (400 games, even 25%). The
largest weight change ever measured here was `power`'s +5.8 points.

And 74% of the pool's 1,771 targeted slots (on 1,652 cards) classify automatically from the
effect vocabulary. The rest fall mostly into four buckets a rule settles: bounce (160 slots,
by the zone it returns from), Equip and Aura moves (104, already restricted by their target
spec), reanimation (52 — the best card in any graveyard is the one to take) and mill (47).

### v3, and why it is retired rather than re-fitted

v3 had a bug that made it cast at most one spell a turn. After a spell is cast its caster
receives priority with the spell on the stack (rule 117.3c); `PlanBotController.act` then walked
the rest of its plan, found nothing castable at instant speed, *consumed* every entry, and passed
for the rest of the turn. Holding Forest, Grizzly Bears, Llanowar Elves and Centaur Courser with
mana for all of them, v1 and v2 play all four; v3 planned all four and played the Forest and the
Courser. The rollout-side `PlanController` has the same walk, and the planner's frontier was
captured at that same stack window, so the search could only ever append instants after a
spell. It is also the likelier explanation for "v3 skips one land drop in eight" in
`bot-v3-search.md` than the tie trap: a plan with the land after a spell loses the land.

Patched (wait while the stack is busy; capture the frontier and build the plan only at an empty
stack) and re-benched at four players against three v2s, 100 games each:

| | vs three v2s (even 25%) |
|---|---|
| v3, fixed | 16.0% [10.1, 24.4] |
| v3, fixed, with the polarity-aware v1 under it | 24.0% [16.7, 33.2] |

So parity at best, at several times v2's compute: at four players its 1 s plan budget buys ~3-6
plan evaluations a turn past turn 11 (`bot:census`). A better rollout policy is worth ~8 points
to it, which confirms `bot-v3-search.md`'s warning that its ceiling is the policy's competence.
But the same policy work lifts v2 directly, at no extra cost per decision.

## What other card-game AIs do

- **Forge**, the most mature open-source MTG AI, is hand-written rules, not trained. About 150
  per-effect AI classes (`DestroyAi`, `PumpAi`, `CounterAi`, `AttachAi`…) each decide whether an
  effect is worth using and whom it should hit — `PumpAi` puts buffs on its own creatures and
  curses on the opponents', and skips pumps that can't change a combat. Strong with aggro and
  midrange, weak with control, poor with combo, by its own wiki.
  ([wiki](https://github.com/Card-Forge/forge/wiki/AI),
  [ability AIs](https://github.com/Card-Forge/forge/tree/master/forge-ai/src/main/java/forge/ai/ability))
- **forge-mtgx** added a look-ahead on top of Forge's AI on 2026-09-25 that is nearly v2 with
  sampled worlds: Forge's own move, pass and a few more, each played out with Forge's AI on every
  seat and scored by a static evaluator, ties to Forge. It reports 57.3% [53.1, 61.5] against
  Forge's default AI. ([PR #10](https://github.com/lborthwein/forge-mtgx/pull/10))
- **Cowling, Ward & Powley (2012)** ran MCTS with an ensemble of determinizations on a simplified
  MTG with fixed decks. It only reached *parity* with a hand-built expert rules player, at 10,000
  simulations per decision; naive MCTS won 23% against that player; weaker randomized rollouts
  beat expert ones; the expert rules player won 42% against humans.
  ([paper](https://eprints.whiterose.ac.uk/id/eprint/75050/))
- **Hearthstone**: competition winners (2018-20) searched the current turn and scored it with an
  evaluation function; the field's survey says MCTS is "very hard to use effectively beyond a
  single turn given the partial observability", and MetaStone's agent and the Silverfish bot
  search only to the end of their own turn. ([survey](https://arxiv.org/pdf/1907.06562))
- **Legends of Code and Magic** was won three years running by own-turn search with tuned
  heuristics; move ordering, pruning and lethal detection mattered most, and predicting the
  opponent's hand *hurt*. Deep RL won only once cards were randomly generated, in a far smaller
  game. ([summary](https://arxiv.org/html/2305.11814))
- **RL and LLM play of full-rules Magic** is research-stage: Gym benchmarks over a few Standard
  archetypes, and LLM harnesses on XMage (mage-bench) with no published results. Hundreds of
  decisions a game rules an LLM out for live play; labelling card data offline is a fair use.

v2's shape — search to the end of your own turn, score the board — is the one that wins
elsewhere. What it lacks is Forge's layer.

## The plan

Each step is measured with the behaviour harness (fast, and it measures what a person watching
sees) and, where strength could move, benched at four players. Steps 1-4 change v2 directly;
none of them changes v2's search.

1. **Hygiene.** v2 stops simulating a pass when nothing else is on offer (a third of its CPU);
   one wall-clock deadline covers a whole attack or block declaration, and the search stops
   predictively instead of overrunning by a whole simulation. The room memoizes a bot's legal
   actions for the question it asks. Count-based budgets are untouched, so every seed replays as
   before.
2. **Target polarity** (`engine/src/target-polarity.ts`). For every targeted slot of a spell,
   activated ability, triggered ability or Aura: *harm* (bad for whoever controls the target),
   *help*, *take* (the best target wherever it is — reanimation, a copy), or *either*. Derived
   from the effect tree through a table total over `EffectSpec["kind"]`, so a new effect kind
   fails the build until someone says which side it belongs on; the strongest effect on a slot
   decides (exile-and-gain-life is harm, draw-and-lose-life is help). Auras read their `attached`
   statics. A slot whose target spec already names the side ("creature you control") is not
   second-guessed. A small override table covers what the vocabulary gets wrong. Lives outside
   `bot/` so decision modules may use it.
3. **v1.5.** `HeuristicBotController` picks targets by polarity and a cheap static value (a
   creature's stats, a planeswalker's loyalty, a card's mana value) instead of the first legal
   one, hides offers whose only legal targets are on the wrong side, and does the same for
   trigger targets and an Aura that enters without being cast. It is v2's fallback and combat
   stand-in, so v2 improves without being touched.
4. **v2's candidates.** Target options are ordered by polarity and value before the cap, for
   spells, abilities and trigger targets, so the eight combinations v2 simulates are the eight
   worth simulating. Wrong-side options go last rather than away: Brash Taunter fighting its own
   creature is right, and only the search can tell.
5. **Evaluation.** A creature that can't attack or block loses its combat value; `lifeDanger`
   swept with a lower `life` so two life at 40 costs less than a card (Sign in Blood scores
   exactly zero today, and ties go to passing); and the `smarter-bots.md` Phase 7 terms that v3
   was meant to make unnecessary — mana production, draw engines, the commander on the
   battlefield, commander damage dealt. Each additive at weight zero, swept at four players.
6. **Measurement.** The harness becomes `bot:behaviour`. The scenario gate grows a case for each
   failure above, at four players where the failure needs a wide board.
7. **Retire v3**: `bot/plan.ts`, `plan-bot.ts`, `determinize.ts` (unless v2 takes up sampling),
   `test/bot-plan.test.ts`, the `bot:plan`, `bot:census` and `bot:rollout-cost` scripts,
   `BOT_PLAN_BUDGET_MS`, and the v3 paths in the scenario, harvest and tune workers and in
   `room-pacing.test.ts`.
8. **Weights fitted to scenarios** (added 2026-09-27, the user's suggestion). Hand-built
   positions with a known right answer, many more of them, and the question each one asks of
   the weights: what would they have to be for v2 to get it right, and what would that break?
   Then bench the vector those answers add up to. This is comparison training — Deep Blue's
   evaluation tuned to agree with grandmasters' moves, Bonanza's (MMTO) with professionals' —
   rather than `bot:fit`'s regression on who won, which found `power` at 2.03 where play peaked
   at 0.5.

Not planned: a worker thread for the bots (v2's 300 ms fits the think pause it already hides
in; revisit only if a budget grows), learned evaluation (after 2-5, over the polarity and role
features they add), and difficulty levels (v1.5 is a respectable easy bot when someone asks).

## Progress

**Step 1, done (2026-09-26).** v2 lists its candidates before simulating anything and passes
without a rollout when there are none; the time budget stops predictively after its two
baselines; one budget covers a whole attack declaration, v1's swing scored first; the room
works a bot's legal actions out once per question. Count budgets are untouched, and a seeded
check bore that out: six two-player games with no time budget replayed move for move
identically on the old build and the new, with dead and mana-only windows ~10x cheaper (5.1 ms
to 0.4 ms), every other kind of window unchanged, and whole games 34% faster. Under the live
300 ms budget at four players, attack and block declarations over budget fell from 23% to 8%.
The first version of the predictive stop could stop *before* v1's move was scored when the
passing baseline alone was slow — 79 windows in 24 games that passed where v1 would have acted
— which is why it now waits for both baselines.

**Step 2, done (2026-09-26).** `engine/src/target-polarity.ts`. With a rule for every effect
kind rather than the prototype's shortlist — bounce read by the zone it returns from, Equip and
reanimation and mill given sides, removal outranking its consolation — **98.6% of the pool's
1,771 targeted slots classify** (967 harm, 764 help, 15 take, 25 either), against the
prototype's 74%. So no labelling page: what's left is a transform, an animated land, a suspect,
which really are the board's call. There is no override table yet; the first card the
vocabulary gets wrong in a way that matters will start one.

**Step 3, targeting done (2026-09-26).** `HeuristicBotController` aims casts, activations,
trigger targets, an Aura entering uncast and a Clone's copy by polarity and `targetValue`, and
leaves alone anything whose only legal targets are on the wrong side. Benched against the
unaimed v1 of the baseline build, three of them at four players, 400 games: **30.0% [25.7,
34.7]** (even 25%), in line with the prototype's 32.8%. One difference from the prototype is
deliberate and untested: it valued a player target at 100 minus their life, so burn always went
face; `targetValue` puts a healthy opponent's face below a real creature and a dying one's above
it. Still to do in v1.5 proper: "you may", sacrifices, discards and which ability to activate.

**Step 4, done (2026-09-26).** v2 ranks each slot's options by polarity and value before the
cap (`aimOffer`), for spells and abilities and for trigger targets; the scenario gate gains
"removal finds the threat on a wide four-player board" (eight older creatures, two of them the
bot's own, before carol's 6/4 — without the ranking v2 killed one of carol's Bears). With
steps 1, 3 and 4 together, on the same 24 four-player seeds at the live 300 ms budget, v2's
wrong-side picks fell from **48 of 489 (9.8%) to 11 of 570 (1.9%)**, four of those classifier
artifacts (a spec-forced opponent target, exiles from its own graveyard) and the rest choices
its search made with the right side ranked first.

**What steps 1-4 are worth in strength** — the new v2 against three copies of the v2 seated
before this work began (the baseline build at `cfbf98be`), four players, count budgets:
**28.6% [24.1, 33.6] over 339 games** (even 25%). The first 199 games read 30.7% and the next 140
25.7%; the run was stopped there, because step 5 is benched against a fresh baseline anyway. So
a few points at most. These steps were fixes to what a watching player sees — wrong-side targets,
wasted CPU — and they bought that; strength is the evaluation's job (step 5).

**Step 5, first finding (2026-09-26): modal spells were cast wrong, not valued wrong.** The
card v2 most often left in hand at the end of its turn was Clan Defiance, and not because the
evaluation disliked it. A targeted modal spell ("choose one or more —") got exactly one candidate:
every fillable mode at once, each aimed at its first legal target — X damage to its own flyer, its
own creature and itself — and, in both v1 and v2, **cast without an X, which the engine reads as
0**. Now v2 tries each choice of modes (as many as allowed, each alone, then the rest, capped at
eight) with each mode's targets ranked and X at its maximum, and v1 leaves out a mode it could only
aim at its own side and passes its X.

**Step 5, the terms (2026-09-26).** Each term went in additive at zero and was benched against
three copies of the vector it would replace (`shipped-2026-09-23`), four players, 400 games, count
budgets, even 25%:

| Weights changed | Result |
|---|---|
| `nonlandMana` 1, `drawEngines` 2, `commanderOnBoard` 2, `idlePower` 0.5 | 26.0% [21.9, 30.5] |
| `life` 1 → 0.5, `lifeDanger` 0 → 1 | 24.8% [20.8, 29.2] |

Neither is a strength result. 400 four-player games resolve about four points either way, and
a term that decides the odd game moves the win rate by less than that; what the runs rule out is
a loss that size. So the weights that ship are the ones a scenario shows fixing something a
player would see, and the rest stay at zero:

- **`idlePower` 0.5**, equal to `power`, which it exists to cancel for a creature that can't
  attack. At zero, v2 enchanted its own tapped Craw Wurm with Pacifism whenever that was the only
  legal target: the Aura is a permanent for a card (+0.5 against `hand`) and nothing the
  evaluation counted was lost. An untapped Wurm before combat never showed it — the rollout plays
  the combat and sees the attack go — which is why the scenario's first draft passed at zero and
  the gate's version taps the Wurm.
- **`life` 0.5 with `lifeDanger` 1**, so a point of life costs 0.5 above 15 and 1.5 below, for
  opponents as for the bot. Read the Bones and Sign in Blood, two cards for themselves and two
  life, scored exactly zero with every point worth half a card, and ties go to passing: in 24
  four-player games Read the Bones was the third card v2 most often ended its turn holding. It now
  casts them down to 17 life, and two scenarios pin both halves (cast at 40, hold at 5).
- **`nonlandMana`, `drawEngines` and `commanderOnBoard`** stay at zero for a sweep to find a
  peak, if one exists. Commander damage *dealt*, the fourth Phase 7 term, needed none: the
  evaluation subtracts opponents' features from ours, so the commander damage an opponent has
  taken already counts in the bot's favour.

`shipped-2026-09-26` freezes the result.

In games, on the same 24 four-player seeds with count budgets (`bot:behaviour --weights`, old
vector against new): turns ending with a sorcery-speed spell castable and unplayed fell from 53 of
1,063 (5.0%) to 36 of 1,075 (3.3%) — Read the Bones held 11 times to 1, Sign in Blood 5 to 1. The
price of cheaper life shows in the same list: Fireball held 3 times to 7, Act of Treason 0 to 4,
since damage to a healthy opponent is now worth half what it was. Holding a Fireball against 40
life is defensible; the bench saying it costs nothing measurable is why it ships anyway.

The list of cards v2 ended its turn holding had one more that no weight fixes: Vandalblast, which
at four players v2 casts only on the leader's artifacts, because a trailing opponent's score is
averaged with the other's and counted at a quarter. That is a question of whose threat matters,
not of a term's size; it is in BACKLOG ("Removal only for the leader").

**Step 6, the script done (2026-09-26).** `npm run bot:behaviour -w engine` is the harness this
plan's measurements came from, rebuilt on the engine's own `target-polarity.ts`: wrong-side
targets (and whether a right-side one was legal), own turns ending with a sorcery-speed spell
castable and unplayed (and which cards), skipped land drops, and time by kind of window against
the room's budget. A few dozen games answer what a win rate needs hundreds for, and say why.

**Step 6, done (2026-09-27).** The gate gained a scenario for each measured blunder a position
can pin: Drakuseth's attack trigger at four players (before the ranking, v2 put the 4 damage on
alice herself), Ajani's +1/+1 counter on a wide board (it saw only opponents' creatures, and
passed) and Absorb with only its own Divination on the stack. Run against the v2 from before this
plan (`cfbf98be`), the first two fail and pass now; the third passes on both, since the evaluation
already prices it, but fails for any vector that values three life above two cards (at `life: 5`
v2 counters its own draw spell). Two blunders got no scenario. Garruk's untap can't be posed:
v2 always prefers his −1 Beast to the +1, so no position reaches the untap's targets. And Beast
Within on its own land didn't recur in the positions tried: ranked last, its own lands fall past
the eight targets simulated.

**Step 7, done (2026-09-26).** v3 is retired: `plan.ts`, `plan-bot.ts`, `bot-plan.test.ts`,
the `bot:plan`, `bot:census` and `bot:rollout-cost` scripts, `BOT_PLAN_BUDGET_MS`, and the
`--bot` flag of the bench, tune, harvest and scenario scripts. `determinize.ts` and `simulate.ts`'s
`"playing"` policy stay: `bot:audit --rollout` prices cards with them, and sampling is how v2
would stop reading hands if that is ever worth its noise (Legends of Code and Magic found
predicting the opponent's hand not worth its cost).

**Step 8, the machinery (2026-09-27).** A priority window's rollouts never read the weights (v1
plays every seat in them), so a scenario can be recorded once — every answer v2 simulated, the
state each rollout reached read into features, and the judge's verdict on each — and replayed
under any vector as plain arithmetic: `scoreOutcome`, the same function `evaluateState` now is,
the first of any tie played (`bot/scenario-fit.ts`; `EvalBotOptions.trace` reports the answers).
A test replays every recorded scenario under the shipped weights and requires the bot's own
choice; with ties sent to the last answer instead, four of those go red. A decision's replay is
close rather than exact (a decision inside its rollout is searched with the weights), so every
result is also played for real. `npm run bot:fit-scenarios -w engine` then asks each scenario
the weights get wrong what one weight alone would take to fix it — the nearest value that does,
and what that change breaks — and tunes by hand: the cheapest lever that breaks nothing, one
scenario at a time, each found against the vector as it stands, since levers interact.

The corpus: the gate grew from 16 scenarios to 33, most of them counterweights — seven
development positions (Sol Ring, a Signet, a two-drop, Cultivate, Divination, Phyrexian Arena, a
six-drop), a Counterspell for a six-drop, an edict, a wrath when behind and none when ahead,
Lightning Bolt at a creature and at a lethal face, a combat trick, Beast Within with only lands
to hit, the leader's threat before a trailer's, and a mill trigger at an opponent rather than
oneself. Without them a fit fixes a scenario about holding cards by pricing every card in hand
up and stops casting Sol Ring, whose margin at the shipped weights is half a point. Four
**training** scenarios hold right answers the shipped weights get wrong:

| Training scenario | What v2 does | Levers that break nothing |
|---|---|---|
| Save Counterspell for a threat, not bob's Arcane Signet | counters it, by 1.0 | none: every one stops a development scenario |
| Kill the commander one hit from lethal commander damage | kills the bigger Craw Wurm, by 2.45 | `commanderOnBoard` 0 → 3 |
| Discard the extra land, not the Craw Wurm | a tie, broken toward the Wurm | `handManaValue` 0 → 0.05 |
| Kill a trailing player's Craw Wurm when the leader has none | holds, by 0.58 | `otherOpponents` 0.25 → 0.38; or `power`, `permanentManaValue`, `toughness` ×3 |

The Counterspell scenario is the finding: no weight prices an answer's option value, and
whatever would (`handManaValue`, `untappedMana`, a lower `otherPermanents`) also stops the bot
casting its rocks and draw spells. A feature, not a weight. By hand, the three levers came to
`handManaValue` 0.05, `otherOpponents` 0.5 (0.38 no longer cleared the margin once the first was
pulled) and `commanderOnBoard` 3 — all 33 gate scenarios and 3 of 4 training ones right, played
for real. A joint fit (`--joint`, coordinate descent over every free weight) is kept but not
trusted on a corpus this size: its first try used `graveyard` 0.05 → 1 as a discount on casting,
since every spell cast lands in its caster's graveyard (the mill scenario now rules that out),
and later ones cut `power` from the 0.5 the four-player sweep chose to 0.15 for margins nothing
needed.

**Step 8, the hand-tuned vector (2026-09-27).** Benched against three copies of the shipped
vector, four players, count budgets: **26.8% [22.7, 31.4] over 399 games**, level (even 25%). By
step 5's rule — a fix a scenario shows, and a bench that rules out a loss — it ships, frozen as
`shipped-2026-09-27`, and the three scenarios it fixed move from training into the gate (36
there; the Counterspell one stays in training). The 400th game ran past the bench's 25-minute
limit, the first timeout in any of these benches, and replaying it found a slow game rather than
a hung one: dave activating Lathliss, Dragon Queen's "{R}: Dragons you control get +1/+0" a dozen
times and more a turn off a pile of Treasures, each activation a full search of a
seventy-permanent board at eight to ten seconds. v1 caps any one ability at four activations a
turn; v2 has no cap (BACKLOG). The new weights only steered that game there — replayed with the
old ones, the same seed ends at turn 38.

In games (`bot:behaviour`, count budgets, 48 four-player seeds, the old vector against the new on
each): turns ending with a sorcery-speed spell castable and unplayed went from 91 of 2,260 to 81 of
2,254; Vandalblast was held 9 times to 5, Fireball 10 to 5, Act of Treason 4 to 0. One new habit
came with it: wrong-side targets with a right-side one legal went from 12 to 23, nine of the new
ones an opponent's attacking creature pumped (Kessig Wolf Run, Fires of Yavimaya, Unleash Fury,
Ajani's counter), which the old vector never did. That is `otherOpponents` working as set —
damage one trailing opponent deals another now counts double what it did — on mana the
evaluation prices at nothing (`untappedMana` is 0), so pushing someone else's attack costs the bot
nothing it can see. A real multiplayer play, and an odd one to watch; BACKLOG has it. (The
first 24 seeds alone read 8 wrong-side picks to 19, the next 24 read 18 to 18: which games a
vector steers into moves these counts as much as the vector does.)

**Step 3, v1.5's other choices, done (2026-09-27).** `engine/src/effect-worth.ts` is the other
half of target polarity: what an effect is worth to one player once its targets are chosen, as a
coarse signed number (a card about 2, a point of life a quarter of one above 15 and three
quarters below, removal 4), read off the targets through `slotStrengths` and off the player scope
for the kinds nearly every optional clause is made of. v1 now takes a "you may" or pays a
punisher when that beats what declining lets happen, takes a modal choice's best modes, sacrifices
its cheapest permanent (a token below a card), discards surplus lands and what its board can't
cast soon, and activates the ability worth most, never one worth less than nothing.

What changed, read off 40 four-player v1 games with the old v1 asked every question beside the
new: 690 disagreements, nearly all the intended ones. Draws, life, tokens and land searches the
old v1 declined (Windreader Sphinx, Sangromancer, Isperia, Emeria Angel, Solemn Simulacrum);
Rhystic Study's {1} paid; Titan Hunter no longer fed its own Windreader Sphinx and commanders for
a point of life, 40-odd times; edicts paid in tokens. One misread turned up and was fixed:
exiling a card from a graveyard read as `exile`'s decisive removal, so Scavenging Ooze's nibble
outranked Vitu-Ghazi's token. The same comparison for v2 (the old build's v2 asked beside the
new, six full four-player games): 22 disagreements, about four a game — Isperia's draws taken,
Rakdos Charm on an opponent's Bident rather than passing, Dawn of Hope's {2} kept when short —
and nothing a watching player would call a blunder.

In strength, level. The new v1 against three old v1s: **26.7% [23.7, 29.8] over 800 games**
(even 25%). v2 on the new v1 against three v2s on the old: **21.8% [17.1, 27.2] over 254
games**, stopped there, before the Ooze fix, once the decisions had been read one by one and
shown nothing systematic; it shipped on those decisions rather than on the bench, which didn't
rule out a loss. The bench's one refused action was an engine bug, fixed alongside: a convoke
offer's proof could tap a green mana creature for generic that a mana-affordable cost needed for
its colour (Hour of Reckoning with Avacyn's Pilgrim), so a driver echoing it was refused the
cast; a mana-affordable offer now carries no proof.

**After the plan: seed 50 (2026-09-27).** The one game of the step-3 A/B bench that ran past its
25-minute limit, replayed and read turn by turn from a snapshot of its turn 40 (alice's tenth).
Three things kept it from ending, each found only once the one before was fixed:

- **One search per activation.** Lathliss, Dragon Queen's "{1}{R}: Dragons you control get
  +1/+0" and Scavenging Ooze's "{G}: Exile target card from a graveyard" were each a full search
  of a seventy-permanent board per activation, ~30-45 s at count budgets. v2 now also tries an
  ability as a batch (as many activations as the mana allows, one candidate; a targeted one both
  at the same target and at a new one each time) and plays the rest of a chosen batch without
  searching, then holds its pass while the stack resolves. The same hold covers the window after
  its own spell and every window after it passed, until something new lands. v1's four-a-turn
  cap wasn't copied: with the mana for it, twelve pumps is right, and the batch lets the search
  say so at the cost of one decision.
- **Treasures counted without end.** With Old Gnawbone and Atarka, every pump made eighteen more
  Treasures off a player already dead, each worth `otherPermanents` (2): +640 a batch, forever.
  Identical noncreature tokens past four now go to `extraTokens`, at 0 — any positive weight
  keeps that loop profitable. The champions carry their old `otherPermanents` there, so they
  score exactly as they did.
- **What's left is size.** With both fixed the game ends, alice winning on her tenth turn, 15.5
  minutes after it began: a turn of ten spells at ~33 s a search. Not benched; shipped on the
  replay, and on the decisions read along the way. Still open, in BACKLOG: mana spent in the
  upkeep on a pump that only matters in combat.

**After the plan: pump timing and twin targets (2026-09-27).** An until-end-of-turn pump, keyword
grant or animation is no longer a candidate where it can't matter — outside combat, outside the
bot's own first main phase, with nothing on the stack — for v1 and v2 alike. Read with
`bot:diff` against the build before it, over six four-player games: 18 of 13,875 decisions
changed, every one of them that waste — the live v2 had been casting Unleash Fury on an
opponent's creature in its own upkeep, three turns running, and activating Kessig Wolf Run for
X=6 there. And twin targets, tokens nothing tells apart, are one option before the candidate
cap (`bot/twins.ts`, on the token fold's own key): seven Treasures are one simulation.

**After the plan: a threat to me (2026-09-27).** The evaluation weighed each opponent by where
they stood — the leader at `opponent`, the rest averaged at `otherOpponents` — and nothing in it
asked whose creatures were pointed at the bot. So v2, with Murder in hand while a trailing player
attacked it with a Craw Wurm, killed the leader's identical Wurm at home and took six ("kills the
creature attacking it, not the leader's", now in the gate). The attack itself is invisible where a
search scores a move — at the end of the turn, when nothing is attacking any more — so the game
now remembers who last attacked whom (`PlayerState.lastAttackedBy`, public information), and a
subtracted `threat` feature counts opponents' creatures by the combat damage they could turn on
us: in full from a player who attacked us within the last round, split across their opponents
otherwise, and as a share of what we have left to lose (life, or a commander's remaining 21,
whichever is nearer — so Anafenza three short of lethal commander damage still outranks a bigger
Wurm). `bot:fit-scenarios` found the lever at 1.5, breaking nothing; `bot:diff` against the build
before showed that as removal-happy (a Fireball on a Cat token over Phyrexian Arena), so the term
was scaled by life and shipped at 1.0, where the scenario flips at ~0.66. At 1.0, 44 of 14,532
decisions changed over six four-player games: more favourable blocks and chump blocks at low
life, removal on the creatures that mattered, and more sweepers — the one thing left to watch
(BACKLOG). Frozen as `shipped-2026-09-27b`. Not benched.

**After the plan: a Counterspell's reserve (2026-09-27).** v2 countered an opponent's Arcane Signet
with its only Counterspell, and no weight on the old terms held it without also stopping the bot
casting its rocks and draw spells. A new feature, `answers`, counts the counterspells in the bot's
own hand (anything whose spell, or one of its modes, counters a spell), so casting one gives up a
reserve on top of the card: the bot counters only what's worth more than that. Measured at four
players before the reserve, countering was worth 0.4 against a Sol Ring, 0.9 a Signet, 1.85 a
Divination, 2.35 a Cultivate, 4.6 a Grizzly Bears, 11-13 a Craw Wurm, Serra Angel or Shivan
Dragon, and 26.8 a Wrath of God on three of our creatures; `answers` ships at 3. Rhystic Study
scored 1.4, below a Divination, because `drawEngines` stood at 0: the user's point was that it's
almost always worth a counter, so `drawEngines` goes to 4 (5.4 to counter one). Three gate
scenarios pin it: saves Counterspell for a Signet, counters a Rhystic Study, lets a Divination
through; each fails without its weight. `bot:diff` against the build before, six four-player games:
28 of 11,693 decisions changed, all from `drawEngines` (no starter deck plays a counterspell) —
draw engines cast ahead of creatures (Greed, Dawn of Hope, Midnight Reaper, Elemental Bond),
removal and Cleansing Nova aimed at opponents' engines, an Abrade held rather than spent on a Sol
Ring, and an edict answered with the commander over Mentor of the Meek. Frozen as
`shipped-2026-09-27c`. Not benched.

**After the plan: a threat that can't attack us (2026-09-27).** `threat` counted every opponent's
creature that could attack at all, so Vow of Duty's +2/+2 on an opponent's creature read as more
threat, and v2 held the Vow ("puts Vow of Duty on the creature attacking it", now in the gate).
The term now asks the attack rules themselves who each creature could attack at its controller's
next combat (`playersAttackableNextTurn`, over `whyCannotAttack` with `AttackAsOf.nextTurn`, which
ignores being tapped or summoning sick now): nothing from one under our Vow of Duty, goaded by us
with someone else to hit, or pacified, and a creature that can't attack everyone is split across
only those it can. `bot:diff` against the build before, six four-player games: 2 of 13,355
decisions changed, both Kardur, Doomscourge cast over another spell (its "attack a player other
than you" now reads as less threat). The feature scan costs about 0.25 ms more per evaluation on
seed 50's 73-permanent board. No weight changed.

**After the plan: big boards, first cut (2026-09-27).** A CPU profile of seed 50's turn 40 (73
permanents, 705 s) put 93% of the time in the engine running rollouts and under 1% in cloning and
scoring. The largest single piece, 27%, was the batch asking the full `legalActions` between
activations just to see whether that one ability could be activated again, which plans a mana
payment for every ability on the board. `Game.legalActivationsOf` answers for one source (the
same enumeration, moved into `pushActivations` so `legalActions` keeps its order and every fuzzer
seed replays unchanged), and a test checks it equals `legalActions` narrowed at every window of a
four-player game. The turn now takes 508 s with the same decisions. The next piece: activating an
ability planned its mana payment twice, once to check it could be paid and again to pay, each
rebuilding `manaSources` over the whole board. Checking and planning now share one computed-cache
region (nothing mutates between them), and the turn takes 366 s, all 92 decisions unchanged —
about half the 705 it started at. Then static conditions: Tyrant's Familiar's "as long as you
control your commander" was asked 58,000 times in 30 seconds, once per event (the trigger scan lists
its granted attack trigger) and per characteristics fold. A per-region cache of condition answers
hit 116 times, since a region lasts one event, and was taken back out. The cost was elsewhere:
`matchesFilter` read every object's types before any clause, running the layer-4 fold (uncached
under a condition) on all 73 permanents to answer a filter that never asks about types. It reads
them only when a clause does now (331 s), and a count against a threshold ("controls at least one")
stops when it reaches it (259 s — 63% under where the day began). Profiling an ordinary four-player
game rather than seed 50 found two more: state-based actions walked every object in the game —
every library card — on every pass to find tokens that had left the battlefield, which `moveObject`
now records as they leave; and the bot's combat maths read land types (landwalk) over the whole
battlefield per land type, outside any cache region. Together an ordinary game's first 40 turns go
from 13.1 s to 10.5 s, with no decision changed. Two more ideas were built, measured at nothing and
dropped: deferring conditional trigger grants in the trigger scan (the lazy type read had already
taken their cost), and sharing casting's mana scan (0.3% of an ordinary game). What's left is in
BACKLOG.

**After the plan: deck biases (2026-10-02).** Target polarity and the evaluation are generic,
and a few decks want the opposite: Teval, the Balanced Scale's self-mill deck aimed Hedron
Crab at an opponent. `deck-bias.ts` keys a correction by commander — effect kinds the deck
aims the other way, and weights for its own features only — read off the game state by every
bot and rollout. Design record: `docs/plans/deck-biases.md`.

**After the plan: five BACKLOG items (2026-10-02).** Each pinned by a gate scenario that fails
without its fix. *Transcendent Dragon* (and Mystic Snake, Frilled Mystic: `entersToCounter`)
waits for an opponent's spell (`holdsForASpell`) and counts toward `answers`. *A board wipe that
would take our own would-be attackers* waits for the second main phase (`holdsWipeForCombat`).
*A land search* takes a colour the bot can't make yet first (`land-colors.ts`). *Felothar's
toughness damage* was already read everywhere but `creatureValue`'s move ranking, now fixed.
*The kill planner* (`alphaStrike`'s `killWith`) took the biggest attackers until one opponent
died, so 3+3 at one opponent at 5 left 2+2 short of the other; when the attackers' total damage
covers every killable opponent's life, it tries every subset (up to 10 attackers) for the kill
that spends the least. `bot:diff` against `de252b11`: v1 495 of 74,890 decisions, 365 of them the
Dragon no longer cast into an empty stack, the rest wipes held and land picks; v2 41 of 11,308,
the same kinds.

**After the plan: scry and Equipment (2026-10-02).** *Scry and surveil*: v1 kept every card on
top, and v2 almost always tied to it, since a scry changes the next draw and a rollout to the end
of the turn rarely reaches it. `scry-pick.ts` now makes the call by rule — flood lands (seven or
more counting the hand) and spells far out of reach go, a land fixing a missing colour stays,
surveil bins flashback cards. *Equipment*: probed with both bots across the precons' five, they
already equipped in the plain cases. Three gaps, fixed: myriad's "you may create a token copy"
read as worth 0, so the rollouts declined every copy and Blade of Selves was never equipped at
four players (`effect-worth.ts` values a token copy of our own now); v1 never moved Equipment
(now: to a creature ranking `REATTACH_MARGIN` above the host); and Skullclamp on a 1/1 token,
which is the evaluation's — a training scenario, with `creatures` 2.5 → 2 as the fitter's lever.

**After the plan: early removal (2026-10-04, the user's ask).** `earlyRemoval` (7, `features.ts`):
removal spells in hand count on top of their card in every player's first two turns, so a
Swords to Plowshares waits for a threat rather than the first creature down. Pinned between
"holds Swords to Plowshares for more than a wall" (6) and "kills a Craw Wurm ramped out on turn
two" (8). Scenario boards are built on turn 1 but stand for the middle of a game, so
`scenarios.ts`'s `midGame` moves their clock four rounds on; the two early ones set theirs
back. `bot:diff` against 3dd3bc8d: 18 of 27,639 decisions over 12 four-player games, all one
held Swords (a Reassembling Skeleton, round 2). Also that day: a card chosen for an opponent
(Tasigur, the Golden Fang) is the one least useful to them.

**After the plan: early acceleration (2026-10-04, the user's ask).** `earlyMana` (6, `features.ts`):
`nonlandMana` again, in full through round 2 and fading to 0 by round 6, for every player — so
a turn-two Sol Ring or Llanowar Elves is worth killing (and casting), and by mid-game a rock
is one source among many. Pinned by "destroys an early Sol Ring over a Warhammer" and "kills an
early Llanowar Elves" (which needs more than 4.2, over `earlyRemoval`), with "later, destroys
the Warhammer in use over a Sol Ring" on the other side. `isRemoval` now reads a modal spell's
modes too (Abrade). `scenarios.ts`'s mid-game clock moved to round 9, past the fade. `bot:diff`
against 2b1f63c8: 22 of 27,452 decisions over 12 four-player games — Arcane Signet and Orb of
Dragonkind cast ahead of spells in rounds 2–3, Dismantling Wave at a Sol Ring over cycling it,
a Lightning Bolt held from a Scavenging Ooze, and a few attacks and blocks. Since 2026-10-12
it counts lands past one per land drop had too (a turn-two Rampant Growth lost to Roiling
Dragonstorm's loot without it — `docs/bot-misplays.md`), with a creature fetch held until its
moment (`holdsCreatureFetch`) so the land it now scores doesn't crack Sakura-Tribe Elder early.

**After the plan: tokens and spare life (2026-10-04, the user's call).** Two terms that only work
together. `smallTokens` (1.4, subtracted): creature tokens of 1 power and 1 toughness, whose body
`creatures` priced like any other — two cards from Skullclamp, or a card and a Treasure from
Deadly Dispute, scored below one. But six life at 35 cost 3 at a flat 0.5 a point, more than
Dispute pays, so no token value both refused the chump at 35 and made the trade. `lifeSurplus`
(0.3, subtracted): our own life above 30, so a point there is worth 0.2. Tokens between 1.3
(Dispute) and about 1.6 (the commander chump) are then right. Our own only: discounting an
opponent's life too made chip damage at 40 worth less, and `bot:diff` showed a dozen attacks held
back. Against b1fb5793 over 12 four-player games: 72 of 28,689 decisions — Staff of Compleation
and War Room paying life for cards, token trades in blocks, and fewer 1/1 tokens made (March of
the Multitudes, Raise the Alarm, Dawn of Hope); BACKLOG watches the last. The A/B bench behind
the push (one seat on 9ef11193 against three on b1fb5793, four players, 400 games) came back
level: 25.9% [21.9, 30.4], three timeouts counted as even.

**After the plan: chained spells (2026-10-04).** A first spell of the turn was never worth the
payoff it set up, since the rollouts pass our own seat for the rest of the turn. On our own
turn, while we have a "whenever you cast" payoff on the battlefield or the stack, or castable
from hand or the command zone (Shiko and Narset cast from there is the turn's first spell
herself — the user), and a spell castable now that its trigger would see, the priority search
uses the `"acting"` rollout (`castPayoff` in `eval-bot.ts`; narrowed to that 2026-11-10, the bot
audit's S5 — it had been on at every window of the game for any seat holding such a card); a castable payoff permanent goes first when
something can follow it (`payoffFirst`); and v1, which plays our seat in that rollout, aims a
spell copy's new targets away from the original's (`chooseTargets`/`copyPolarities` — it kept a
copied Bolt on the Bears the original was killing). `bot:diff` against fc11d433: 203 of 32,924
decisions, nearly all the Jeskai and Shiko seats, 753 s for 12 games against ~660 before. A/B
bench (one seat against three on fc11d433, 400 four-player games, 14 workers): 24.4% [20.5,
28.9], level.

**After the plan: the counterspell reserve follows the opponents' hands (2026-10-04).**
`answers` held a Counterspell at a flat 3 whatever was left to come. The feature is now scaled
by the living opponents' average hand size over three cards, capped at double
(`answerHandScale` in `features.ts`; hand sizes are public): into empty hands the bot counters
what's in front of it, into full grips a Grizzly Bears (4.6) goes by. The answers scenarios give
the opponents three cards each (`holding`), where the reserve is what it was; two new gate
scenarios hold the ends ("counters a Grizzly Bears when every hand is empty", "lets a Grizzly
Bears by while every opponent holds a full grip", the second wrong under the flat reserve).
`bot:diff` against c513665e: none of 32,997 decisions over 12 four-player games — hands near
three, where nothing changes, are the common case.

**After the plan: the 2026-10-04 evening captures.** Seven captured from the user's dev-server
games. Fixed, each with a gate scenario that fails without it: Tree of Redemption swapping 40 life
for a 0/40 (`toughness` now counts at most `TOUGHNESS_CAP` 10 a creature); Encroaching
Dragonstorm taking two Forests with Command Tower out (`newColorsFirst` now spreads a multi-land
search by sources, not only missing colours); Beast Within cast in our own main phase
(`holdsCompensationFor` keeps a token-compensating removal instant for its target's
controller's turn). Already right on today's build: Sol Ring behind a tapped Woodland Cemetery
on turn one (`earlyMana`), Adaptive Training Post with nothing to copy (the chained-spells
work). Open: Colfenor's Urn before Citywide Bust (BACKLOG), and the attack spread at the open
player (a question for the user).

**After the plan: a creature's track record (2026-10-06).** The user's question: a removal spell
should go to the creature that has actually been drawing cards or hitting players, not only the
one whose printed text says it might. The engine keeps a per-permanent `tally` (`state.ts`:
damage to players and cards drawn, with the current turn's share held apart in `thisTurn`, and
reset when the object changes zones), and `damage-dealt` events now name their source (`by`).
`trackRecordOf` (`features.ts`) reads only *settled* turns — reading the current turn let a
rollout's simulated damage count as evidence, which broke four gate scenarios — and counts the
cards drawn beyond what `drawRate` already prices, plus damage/4, per round, capped at 3, and
only once there is at least one card's worth of evidence (below that it moved the Deadly
Dispute scenario's 0.13 margin). It is a feature (`trackRecord`, weight 3: the new scenario
flipped at 2.5; every champion snapshot carries 0) and feeds target ranking: `engineScore`
(`drawRate + tokenRate/2 + trackRecord`) scaled by `RANK_ENGINE` 6 joins `targetValue` in
`aimOffer`'s ranking, since at 4 it was lost in `targetValue`'s scale. New gate scenario
"removal takes the creature that has been drawing cards"; the gate passes 129/129. `bot:diff`
against 776bad8: 56 of 13,575 decisions over six four-player games, all judgment calls. A/B
bench (one seat against three on 776bad8, 160 four-player games, 4 workers): 21.9% [16.2, 28.9],
level — it ships as a fix a player can see, on that and the scenario.

Read decision by decision (the user asked), two of those 56 were wrong and both were the track
record's: at 3 life Sublime Epiphany bounced Dragonlord Dromoka (7 damage dealt) instead of a 9/9
Ob Nixilis, the Fallen whose landfall drain was lethal, since the tally counted damage and not
life loss; and Ob Nixilis's controller declined its own drain, because a rollout that played into
the next turn made its simulated damage a settled turn (the track record moved by 0.9 between the
two answers, at weight 3). The tally is now `lifeTaken` (damage or life loss), and every decision
reads track records off the real board in front of it (`withTrackRecordEvidence`). The diff also
showed Necropolis Fiend shrinking its own creatures on both builds: `amountSign` read a
`{ product: ["x", -1] }` as positive (also Defile, Grim Hireling). Re-diffed against 776bad8 after
the three fixes: 19 of 14,310 decisions, the Fiend now aimed at opponents, the rest attack splits
and spell order; the X=0 activation it still makes is in BACKLOG.

**After the plan: early removal fades, a commander counts less (2026-11-11, the user's ask).**
The user saw the bots spend Swords on a fresh two-mana commander on their third turn. Two
reasons: `earlyRemoval` stopped dead after round 2, and `commanderOnBoard` (3) made any
commander on the battlefield worth a removal spell on its own. Now `earlyRemoval` fades like
`earlyMana` — in full through round 2, to nothing by round 6 — and `commanderOnBoard` is 1
(a commander comes back from the command zone, so killing one buys little; what it does is
counted elsewhere). A turn-two Sol Ring or a Rhystic Study is still worth answering through
`earlyMana` and the draw engines. Pinned by "holds Swords from a two-mana commander on its third
turn"; the fade alone didn't pass it. Gate 227/227. `bot:diff` against 9e7c907b4: 17 of 12,186
decisions over 6 four-player games — a Lightning Bolt held from a Pest token and a face (5), an
Infernal Grasp and a Worldsoul's Rage held in rounds 3 and 5, and four casts where the bot played
another spell before its own commander (Emmara, Elsha): a commander worth less on the board is
cast a little later; the rest attack splits.

**The initiative and dungeons (2026-10-19).** Two new things for the bots (`docs/plans/
initiative-dungeons.md`). The venture decision: v1's `chooseVenture`, which v2 inherits, scores
each room's ability with `effectWorth`, aiming any targets at the best legal ones (`roomWorth`;
a room with no legal target is worth 0, since the ability is removed, 603.3d). It adds half the
best path on from that room, and picks a dungeon to enter the same way from its top room. Before
this the bot took the first room offered. With no creature it now takes Lost Well over Forge
(`dungeons.test.ts`). In combat, a new feature `initiative` (weight 3, the same as `monarch`;
every champion snapshot carries 0) values holding it. The new gate scenario "attacks the
initiative's holder" has two open opponents: without the initiative v2 swings at the one lower
on life, and with it at the holder. It passes at weight 0 too, because the rollout already sees
the steal and Secret Entrance's land, so the weight is for defending it. The gate passes 201/201.
No `bot:diff`: the feature is 0 in every recorded position, since none has the initiative.

**Combat rules (2026-11-08, need-key themes step 7, theme 11).** `restrict` is the one effect that makes a combat rule. `target-polarity` reads it through `combatRuleHelps` (a must-be-blocked or can't-be-blocked helps what it's on, the rest hurt) and aims `combatRuleSlots` at the player it's made to attack. `features.ts` and `combat-math.ts` read the words as they did: a scoped record ("can't attack you") isn't a blanket "can't attack". A new aim reaches the bots through the offers, which they already read.

**Play permissions (2026-11-08, need-key themes step 7, theme 10).** A permission is one record now: `candidates` already see what it offers, through the legal actions. `effect-worth` values `impulse-exile` (most of a card each, less for "this turn") and `grant-play`; `target-polarity` reads `grant-play`'s slot; `features.ts` reads `mayPlaySelf`.

### The audit's step 1 (2026-11-10)

Four misplays from `bot-audit-2026-11.md`, fixed as `bot-audit-fixes.md` step 1 records: a
sacrifice cost spares the outlet and whatever watches the sacrifice (`cheapestFodder`); the turn
planner obeys the crackback guard at its first move and at every step (`lineSafe`); in v2
"payoff first" and "landfall first" are the first candidate the search scores, not an answer
given before it, so removal the turn needs can win; and harmful counters and age counters score
nothing. Two of this record's rules are therefore ordering hints in v2 now, and rules only in v1.

### The audit's step 2: the clock (2026-11-10)

How v2 answers when its wall clock runs out (live rooms only; with no clock nothing changed).
A rollout is stopped at the decision's deadline instead of finishing past it. A priority search
stopped before any candidate was scored plays v1's pick when that is a cast the search listed,
unscored, and otherwise passes: it used to pass whatever v1 wanted. Never v1's activation,
which a full search turns down at most windows. Once a search's first rollout hasn't fit, the
rest of that turn starts none: priority windows are answered the same way, awaited decisions
with v1's answer. So on a board too big to search, v2 plays roughly v1's casts and v1's
answers, at v1's speed, and searches again when a new turn's first rollout fits.
`bot-audit-fixes.md` step 2 has the mechanism and the measurements.

### The audit's step 5: a card in hand has a quality (2026-11-10)

`hand` counted a card as a card, so one card traded for another scored a wash, and a rule cast
each kind anyway (`isCantripDue`: cantrips, then tutors). The evaluation now has `handQuality`
(`bot/hand-worth.ts`): each card of our own hand is worth its quality, 1 for an average card,
0.5 to 1.5. Card flow is 0.4 a card netted, so drawing is always a gain; a tutor is 0.85 of the
best card it can find; a creature goes by its body; a land is 1.25 as the next land drop and
0.5 once seven are out; a card the lands can't reach is marked down. Targeted spells and
noncreature permanents stay at 1. A dig (Demonic Consultation, Tainted Pact; `bot/dig.ts`,
2026-11-23) is priced as a tutor too: 0.85 of the card it would name among the names safe to
dig for, or of what it expects to stop at; and our own cards in exile count into `library`, so
what a dig exiles isn't charged 0.05 a card. A card that wins the game this turn is dug for
past that rule (`bot/dig-win.ts`): found by playing the turn out with each castable card in hand,
and named whenever it is found more often than not.

What changed in how v2 picks: it casts cantrips, loots and tutors because the search scores
them a gain, at any window where nothing else wants the mana (in its own main phase before the
land drop, not only at the end of the turn before its own); it holds one when the evaluation
has a reason (`answers`: the mana holds up a counterspell). `isCantripDue` is deleted. What is
left of it is `isSacrificeForCardsDue` (Deadly Dispute on a spare creature), beside
`isSuspendDue` and `isFreeFetch`, which price things that aren't cards in hand. A search into
our own hand takes the card of the highest quality, in v1 too, so a rollout finds the card
the tutor was priced on. `bot-audit-fixes.md` step 5 has the prices and the diff.

### The audit's step 5: engines that aren't draw or creature tokens (2026-11-10)

A permanent that keeps making Treasures or draining the table was a blank permanent: Smothering
Tithe scored under a Grizzly Bears, for the bot's own cast and as something to counter or
destroy. `valueEngines` (`valueRate` in `bot/features.ts`) prices what such an engine pays a
round of the table, in cards, at `drawEngines`' weight: resource tokens at four a card and life
taken from opponents at four a card, each by `engineRate` (per opponent for a trigger on what
opponents do, halved under an `unless` they can pay), capped at a card and a half. A static
that makes our own spells cheaper counts the generic mana it takes off as mana a turn, in
`nonlandMana` (and so in `earlyMana`), like a rock. `engineScore` adds the value rate, so
removal's target ranking sees these engines, and a printed drain is taken off `trackRecord` so
it isn't counted twice.

### The audit's step 5: an interaction is scored on the player it hits (2026-11-10)

`scoreOutcome` weighs opponents by standings: the strongest in full, the rest averaged at
`otherOpponents`, so a permanent of anyone but the leader counts at a quarter at four players.
That is right for a race and wrong for an answer: Rhystic Study was countered from the leader
and let through from anyone else. So a **counterspell, removal or a wipe** is scored on the
opponent it was aimed at. `bot/interaction.ts` reads that off the action: a target an opponent
controls (a permanent, or a spell on the stack) aims it at that opponent, and an effect that
destroys, exiles, damages, returns or has sacrificed everything a filter matches aims it at
all of them. `aimedOutcome` (`evaluate.ts`) puts beside the outcome how each player aimed at
stood in this decision's pass, and `scoreOutcome` takes the one left furthest below that, puts
them back at the pass's score in the standings, and subtracts what they lost at `opponent`:
what the answer took counts in full, once (a wipe counts one board in full, not three), and
everything else that changed is weighed as before. The priority search does this for each
candidate and for the tie-break's lone scores; the turn planner's `value` hook does it for a
line with such a step in it, against the same pass. A player as a target isn't an
interaction (burn at a face is a race), nor is an attack: a softened leader for every move
lost its bench (`deck-autopsies.md`).

**One a permanent of ours was sacrificed for is a trade, and counts half** (2026-12-31;
`isTrade`, `EvalWeights.trade`). In full, a mana elf in the fourth round is worth 8.7 points of
its controller's, and a Hill Giant 8 of ours: Goblin Bombardment ate the Giant for it, and
Goblin Trashmaster Grenzo, Havoc Raiser for an Esper Sentinel. A card and its mana are
worth little kept, which is why the answer they buy counts in full; a creature is as real on
our side as on theirs, and the loss is ours alone where the gain is shared by three. By how
much was read off the 128 trades full bots made in 617 games, each played on with it and
without over twelve deals:

| The trade cost, of what it took | Trades | Win chance for making it |
|---|---|---|
| Nothing (dying anyway, or paid back) | 35 | +1.2 ± 2.2 |
| Up to a half | 34 | +4.9 ± 3.9 |
| More than a half | 38 | -4.5 ± 3.8 |
| It took nothing | 21 | -2.3 ± 5.5 |

Held to a half, the bot makes the 72 worth +3.1 ± 2.2 and leaves the 56 worth -4.1 ± 3.3; a
third, two thirds and four fifths all part them less well. Never more than six points off
(`TRADE_MOST`), which moves none of them: one refused trade in 56 took more than twelve points, and
nobody keeps three small creatures from exiling a Blightsteel Colossus. With one opponent left a
trade is even, and counts in full.

The principle, asked another way: from 43 real positions with a bomb across the table, one to three
of our least creatures traded for it, a point of our own board was worth 0.44 points of win chance,
one of the leader's 0.20 and one of another opponent's 0.12. So an opponent's loss is worth 0.46 or
0.27 of ours, and by what an even table says, a third.

### The audit's step 5: the sequencing rules go to the planner (2026-11-10)

The rules written when nothing looked two moves ahead are no longer asked by v2: a cost
reducer first (`reducerFirst`), a "dies" payoff before the wipe (`payoffBeforeWipe`), a
hideaway land's card before the spell that taps it (`hideawayFirst`), a copy of the next
spell held with none to cast (`holdsForNextSpell`), and a vigilance creature's tap put off
until after combat (`holdsTapForCombat`, deleted with `simulateAfterCombat`). The turn
planner's lines, or the search's tie with passing, make each of those plays; the rules are
still v1's, so a rollout's stand-in still follows them. The follow-up search (`followUps`)
is deleted: `plan: "off"` is the one-move search alone. **One rule of this kind stays, the
only land**: a single land in hand is played before any search. Tried off, the search
weighed the drop against the turn's spells and played it after them or not at all, since a
land that enters tapped, or past what the hand needs, scores below the card in hand.

The A/B at the end of step 5, the bot after it against the bot before it at the live
budget: 26.7% [22.6, 31.2] over 400 four-player games, level. The step's changes are
correctness fixes, each with a scenario; none is shown to add strength.

A cast with convoke takes the payment its offer proved (`castExtras`, `candidates.ts`).
Before, every creature paid generic, the engine refused the cast wherever a creature had to
pay a colour, and v2 never cast such a spell: a decision to watch now that it can.

### A passive permanent is worth a creature of its cost (2026-11-11)

The upgraded decks' card-usage report (`docs/plans/upgraded-decks.md`) showed v2 leaving
enchantments in hand: Ghostly Prison cast in 0 of 8 games it could have been, Smothering Tithe
in 1 of 11, Parallel Lives in 0 of 4, Guardian Project in 0 of 6. A probe (thirty such cards,
each alone, then beside a same-cost vanilla creature with mana for one, then with mana for
both) found the shape of it: v2 cast every one of them alone and with mana to spare, and the
creature first whenever it had to choose, except for the engines `drawEngines` already
prices. A hand that keeps drawing creatures never has the mana to spare.

The cause is in the shared weights. A creature of mana value N scores `creatures` 2.5, its
stats (about N), `untappedCreatures` 0.5 and half its mana value; a noncreature permanent
scores `otherPermanents` 2 and half its mana value, so a four-mana enchantment the rates
don't price is 4 beside a 4/4's 9. Yesterday's engine rates cover cards, tokens, Treasures,
drain and mana; a token doubler, an attack tax, a trigger doubler or a free cast has no rate
and never will have all of them.

`standingEffects` (`standingWorth` in `bot/features.ts`) is the floor under the rates, in
points at weight 1: a nontoken noncreature permanent with a static ability, a trigger that
can fire again or a Saga's chapters is worth its mana value plus 1.5, less what the rates
already score it, never below zero. So Parallel Lives scores a little over a 4/4, Smothering
Tithe the same (its 1.5 points of Treasure taken off), Phyrexian Arena half a point more
than before, Rhystic Study nothing more. Not an Aura or Equipment (the host's worth), not a
planeswalker (`loyalty`), not a permanent whose only trigger is its own entering, not a
mana rock (only activated abilities; `earlyMana` already casts those first in the opening
rounds). For the bot's own permanents the floor shrinks with what could attack it: whole
while that is under a third of its life, nothing when it would be lethal, so a blocker still
comes first under pressure.

**A drawback isn't something a permanent does** (2026-12-31). Entering tapped, not untapping
and a skipped step are static abilities, and "at the beginning of your end step, you lose 2
life" is a trigger that can fire again, so Coldsteel Heart was worth 2.5 points more than Mind
Stone and The Chain Veil as much as a 4/4 with no planeswalker in sight. None of them counts
now (`worksByStaying`, `onlyCosts`; 104 cards), unless it is the price of an engine beside it
(The One Ring's life: without the floor it waited for a Witch Enchanter, 14 points of win
chance the worse, the one turn of 621 kept ones the first version moved), and the life such a trigger goes on
taking is charged at what a drain of the opponents would be paid (`lifeTollOf` in
`bot/upkeep-bill.ts`): six points for two a round at a table of four. The Veil is held until
there is a planeswalker to use it on.

Scenarios, all gated: *casts a tax engine before a body* (Smothering Tithe and a Rumbling
Baloth, mana for one, four players), *casts an attack tax before a body*, *casts a token
doubler before a body*, each failing at weight 0; and *casts the blocker before a tax engine
when an attack is coming* (6 life, facing a Craw Wurm), which failed until the pressure
share. Gate 226 of 226. Tests: `bot-standing-effects.test.ts`.

The first `bot:diff` (27 of 12,923 decisions, six four-player games) was the intended kind,
an enchantment or artifact ahead of a creature and the reorderings that follow, plus two
over-reaches it exposed and that were then excluded: planeswalkers (Ajani ahead of the
commander; a planeswalker's definition carries a static) and one-shot enter triggers (Bitter
Reunion ahead of Sarkhan). It also showed removal going at an opponent's enchantment where
it used to cast a creature (Pest Infestation on Aligned Heart over Rampaging Baloths): the
floor counts for opponents too, as it should, and that one is a judgment call.

The second `bot:diff`, after those two: 25 of 12,208 decisions.

- A passive permanent ahead of a creature or a cantrip (7): Hearthhull (an artifact
  commander) ahead of Eumidian Wastewaker twice, Ghostly Prison ahead of Think Twice, Jaws of
  Defeat ahead of Carven Caryatid, Collective Blessing ahead of Emmara, Herald's Horn ahead of
  a Carnelian Orb, Aligned Heart where it passed. Intended.
- Removal or a rock where it cast something else or passed (4): Pest Infestation on an
  opponent's enchantment over Rampaging Baloths, Protector of the Wastes over Feed the Swarm,
  Izzet Signet where it passed, Fire Diamond ahead of an Orb. Judgment calls.
- Order within a turn (3): Lathliss and her Dragons in another order, Ajani's +1 before
  Avacyn's Pilgrim.
- Attack declarations (10): the same attacker at another opponent, or one creature sent or
  held, since an opponent's enchantments now count towards who is ahead. Judgment calls.

Blind to synergy: Parallel Lives is priced the same in a deck with no tokens. The decks the
bots play carry such cards for a reason, and a rate for each class can replace the floor for
that class when one is written.

### What v1 won't do to itself (2026-11-14)

One live game (room K6DYC, its log in hand) lost by a bot that had won it twice. Its board grew
past what one rollout fits in the 1 s clock, so the audit's step 2 applied for turns on end: v2
played v1's casts unscored and v1's answers. v1 casts what it can, and it cast Crux of Fate at
its own nine Dragons with no creature of an opponent's on the board, then Teferi's Protection
in its own upkeep with the last opponent on 2 life. So the floor a search out of time falls to
was raised, in v1:

- `effectWorth` prices a sweep by the board (`sweepWorth`), and v1 leaves out an untargeted
  modal mode or instant/sorcery worth less than nothing (`modeHarmsUs`, `harmsOnlyUs`).
- "All permanents you control phase out" waits for an opponent's spell or attack
  (`holdsOwnPhaseOut`).
- `holdsManaForMain` covers the upkeep and draw step with only our own abilities on the stack
  (v2's candidates obey it too).
- v1's blocks pair up a menace attacker one blocker kills alone; v2's attack search, which
  predicts defenders with them, had sent a 2/3 menace commander at a 7/7 and a 5/5.

And one in v2's own search: a batch of repeated activations (`simulateRepeated`) tied with a
single one, because spare Treasures and untapped mana score nothing, and Scion of the
Ur-Dragon was activated 19 times at once. An ability that makes a copy isn't batched, and each
activation past a batch's first costs `BATCH_STEP_COST`.

Three gate scenarios, `test/v1-self-harm.test.ts` and `test/v1-blocks.test.ts`.

The same bot then drew its whole library and lost to its draw step. Two weights that were zero:

- `libraryDanger` is 3, above `hand`: a draw that leaves fewer than fifteen cards costs more
  than the card is worth, so optional draws stop there. `effectWorth` keeps the same reserve
  for v1 (`LIBRARY_RESERVE`). A mandatory draw still isn't weighed by v1 (`BACKLOG.md`).
- `extraTokens` is 0.25 over a bounded count (eight tokens past the cap of four, then
  nothing). It was zero over any pile because a value made Treasure-making a gain without end
  (seed 50); bounded, it isn't, and spending a pile on nothing reads as the loss it is.
  `untappedMana` stays 0: that mana untaps.

Neither was swept. Both act where a game rarely goes: a library under fifteen, a fifth Treasure.

### Two games watched on the strong decks (2026-11-14)

`npm run bot:watch -w engine` plays four v2 seats at the live clock on named decks and writes
out every decision with how it was reached. Two games, read through, found three misplays that
are fixed and four that aren't (`BACKLOG.md`):

- **Mana paid in the draw step for nothing.** Smothering Tithe's {2} was paid at every draw step
  by every seat, Mana Vault's {4} at every upkeep. The rollouts pass our own seat, so the mana
  is free to them. v1 now looks ahead to its main phase with and without the payment and
  declines when paying loses a spell it would cast; v2 keeps that answer rather than search it.
  The same shape as the shock land's life and the upkeep hold: a cost paid before the main
  phase, for which only v1's look ahead sees what it gives up.
- **Curiosity on an opponent's creature**: an Aura with only a trigger had no side
  (`auraPolarity`).
- **Suicide when the rollout says we're dead.** With every line scored as lost, their order is
  noise, and a life payment to 0 won it. A move we don't live through never beats passing.

### Holding a card for value (2026-11-14)

The user, of a Reanimate cast at their one-drop: bots "struggle to know when they should hold
off on using a spell to get more value". A card in hand is an average card to the evaluation
(`hand-worth.ts` prices only tutors, card flow and bodies), so whatever a one-for-one spell
does now is a gain over holding it, and a rollout never shows the better target that comes
later. `earlyRemoval` and `answers` hold removal and counterspells by weight, and only early or
against full hands. So the rest are rules, each a floor on what the spell is spent on, in v1's
`wouldCast` and v2's `listCandidates` alike (`controller.ts`):

| Spell | Waits for | Rule |
| --- | --- | --- |
| Reanimation | a card of mana value 4, or 3/4 of the battlefield's average creature | `takeSlot` |
| Removal | a creature worth a Grizzly Bears (v2: by `rankValue`); not held from a commander, a creature attacking us (any attacker until 2026-11-25), or an early mana creature | `removesTooLittle` |
| Instant removal at a creature with no ability (2026-11-25) | that creature attacking us, or one worth a Craw Wurm, while any opponent holds a card | `removesTooLittle` |
| Steal | the same at a 3/3 for three | `removesTooLittle` |
| Counterspell | a spell of mana value 3, and a creature with no ability worth a 4/4 for five (2026-11-25); not held from a commander, a spell aimed at us, or when every opponent's hand is empty | `removesTooLittle` |
| Clone | something on the battlefield worth a 3/3 for three | `holdsCloneForMore` |
| X spell | X of 3 (a permanent: 1), unless it kills a player | `xTooSmall` |
| Instant tutor to the top of the library | the end of the turn before ours | `holdsTopTutor` |

All off at ten life or less, and with a full hand. The floors are hand-set from the cases seen,
not measured (`BACKLOG.md`). Two existing gate scenarios drew the exceptions: "kills an early
Llanowar Elves" and "counters a Grizzly Bears when every hand is empty".

Four more games watched, on the upgraded precons, found the counterspells (Negate at an Arcane
Signet), an upkeep hold that let out any conditional ability (Bonders' Enclave every upkeep),
and a sacrifice for a turn's effect with nothing to answer (Selfless Spirit).

### What a declined payment costs (2026-11-15)

The recurring cause above, looked at for the decisions the engine raises. A rollout passes our
own seat, so mana an answer spends is never missed; an optional payment that costs a spell had
been handed to v1's look ahead (`payingCostsASpell`), whose answer v2 kept without a search.
But v1's rule is "decline whenever a spell is lost", whatever declining costs, and
`effectWorth` prices a sacrifice as one card whatever is sacrificed: v1 lets a 4/4 go to its
echo to cast a Grizzly Bears, and v2 kept that.

**Built.** What the rollouts can't see is the spell; what declining costs, they can. So the
decision is searched as any other, and v1's "decline" stands unless another answer scores
better by `KEPT_PER_MANA` (1.5) for each mana of the spells declining keeps castable
(`manaDeclinedFor`; `bestDecision`'s `keptBy`). Smothering Tithe's {2} against the turn's
four-drop is still declined (paying is half a point better, a Treasure denied, against a
margin of 6); echo on Cradle Guard is paid over a Grizzly Bears (27.9 against 16.0, margin 3).
A shock land's life is unchanged, v1's outright. `scenario-fit.ts` replays the margin
(`lastKept`).

The margin was a flat 3 at first. Six strong-deck games, each payment decision answered by
the old v2 beside the new and each disagreement judged by the turn v2 then played, found one
change in 32 decisions, and it was wrong: at 13 life a bot paid Mana Vault's {4} to be spared
its 1 damage (4 points, with the opponents' boards out) and left its nine-mana commander
uncast. Scaled by the spell, that margin is 13.5. As built it changes nothing in those games
(0 of 37 payment decisions over four strong-deck games) or on the sample decks (a decision
diff, 0 of 12,460): what it changes is the echo kind, which those games don't raise.

**Tried first, and dropped: playing the turn on in the rollout.** The general fix would be a
rollout whose own seat plays the rest of the turn as v1 (`simulate.ts`'s `"acting"`), so the
payment is weighed against the spell v1 then doesn't cast. Three versions, each measured:

1. *Every decision on our own turn.* The gate passed. A decision diff changed 18 of 9,786
   decisions, one of them a bot at 4 life aiming Ob Nixilis, the Fallen's "target player loses
   3 life" at itself: v1, playing on, paid life down to 2 in the other two rollouts and to 3 in
   that one, and at that life a point is worth ninety. `simulate.ts` warns of exactly this: a
   stand-in that acts puts its own mistakes inside the measurement.
2. *Only near-ties of the passing rollouts, and only where the answers leave different mana.*
   2 of 7,924 changed, both noise: Fortified Village came in tapped over 0.12 (v1 tapped
   different lands), and Riveteers Overlook's fetch was judged from five differently shuffled
   libraries, one Swamp at 63.6 and the other at 22.7 by what the turn then drew.
3. *The same, with an edge to beat and the same library required.* Clean on the sample decks
   (1 of 12,466), which hardly ever raise these decisions. On the strong decks they are about
   ten a game, so each disagreement with v1 was judged by letting the real v2 play the turn out
   from both answers. Paying where v1 declined was usually even or half a point better (the
   lost "castable" card was one v2 didn't cast either way), but it also paid Smothering Tithe
   at the cost of two spells v2 would have cast and v1's turn didn't: v1 uses less mana than v2
   does, so a rollout it plays under-prices mana. And the near-tie margin was too tight on real
   boards: with opponents' creatures out, a shock land's 2 life scored over the margin and
   Pantlaza's bot left its commander uncast.

So v1's look ahead stays the default, and the search only overrules it on what it can see.
Two things the judging showed that are not this change's (`BACKLOG.md`): v2's own turn isn't
steady in mana (with one mana less it played a turn 36 points better by its own evaluation),
and v1 still made the echo answer itself, where it plays unsearched.

That last one went the same day. v1 declines a payment for a spell only while paying gains no
more than the spell's delay is worth (`SPELL_DELAY_PER_MANA`, half a point for each mana of the
spells lost, on `effectWorth`'s scale), and `effectWorth` prices sacrificing an effect's own
source as a card and its mana value (`sourceWorth`), where it was one card whatever the
permanent. Echo on Cradle Guard: 3.5 gained by paying, against a Grizzly Bears' 1. Smothering
Tithe's {2}: half a point gained, against a Baloth's 2. Where v1 pays, v2 searches without a
margin; the margin still guards what v1 declines. A v1 decision diff over 40 games changed 3 of
77,320 decisions, all The Gitrog Monster's upkeep: v1 let the Monster go where it now
sacrifices a land. v2's diff, where v1 plays the rollouts, changed none of 12,871.

Gate scenario "pays echo on a 4/4 though it costs the turn's two-drop";
`test/bot-declined-payment.test.ts`.

**The untried idea was tried the same day, and stays** (`bot-next-steps.md`, step 2): in our
own turn, before or in a main phase, each answer is priced by the turn v2's planner finds
after it, with no margin, and a shock land's life the same way. 47 of 179 payment decisions
changed over 16 strong-deck games, net +165 points. The margin above now guards only what
the plan can't price: an opponent's turn, our combat.

### Which card to keep (2026-11-15)

Two of the watched games' misplays were one: asked to discard, a bot threw away the cards its
deck is built on and kept a land. Ledger Shredder connived away Smothering Tithe, Kykar and
Monastery Mentor with four lands out; Grave Pact went to Necropotence at cleanup. `hand-worth.ts`
reads a noncreature permanent as an average card whatever it does (its worth is on the board,
which `standingEffects` and the engine rates price there) and the first land in hand as the
next land drop, 1.25 of a card. So the land outranked every engine.

For a discard, the hand is now read for what to keep (`withHandReadForKeeps`, around the
decision's search): a permanent adds a fifth of what its engine scores once it is out
(`engineWorthDeployed`: its draw, token and value rates, and a noncreature permanent's standing
floor), the same share of its board terms a body already gets; the first land is 1.75, above
any spell's cap, while the board has fewer than four (it is what casts them); and reach comes
off the capped quality, so the best card in hand is worth less while it can't be cast. With
four lands out the fifth land goes before the engines; on two, a five-drop goes and the land
stays.

**Only for the discard.** Read that way everywhere, an engine worth more in hand is worth less
to cast, and a decision diff changed 11 of 12,187 decisions, every one an order of casting
(Haughty Djinn ahead of Guttersnipe). Every answer to a discard keeps the same number of cards,
so there the reading can only change which.

**And the answers tried.** A discard of two from nine has 36 answers and the search plays out
a dozen, drawn from the hand's cheapest cards first (`byManaValue`). So the first run on the
strong decks threw away Fierce Guardianship and a land: every pair tried was among the cheap
cards, and the two weakest were never weighed. A discard from our own hand is now tried from
the cards least worth keeping (`mostWorthKeepingFirst`, `keepFirst`).

Measured: nothing changes on the sample decks, which hardly discard (a decision diff,
1 row of 12,460, the same three cards in another order); over six strong-deck games, each discard answered by the old build beside
the new, 4 of 12 changed. Edgar Markov's bot at cleanup on one land threw And They Shall Know
No Fear and Cordial Vampire where the old one threw Grave Pact and Yawgmoth (the watched
misplay, in the same deck); later it kept Authority of the Consuls over Culling the Weak. The
other two swapped cards the reading couldn't tell apart, Fierce Guardianship for one: a spell
with a target was an average card, under a vanilla 3/3's 1.1.

So, the same day, **removal and counterspells** read as 1.3 there (`worthKeeping`: an instant
or sorcery that `isRemoval` or `isAnswer`, the cards `earlyRemoval` and `answers` already hold
back): over the fifth land and an average card, under an engine. With it 5 of 12 changed, and
Y'shtola's bot kept Swan Song, Mystical Dispute and Fierce Guardianship where it had thrown
one each time.

Gate scenarios "discards a fifth land, not an engine, down to hand size", "keeps its third
land over a four-mana engine it can't cast yet" and "discards a vanilla body, not its removal
or its counterspell"; `test/bot-hand-worth.test.ts`. Left as it was: a creature whose worth is
an activated ability (Yawgmoth, Thran Physician) or a static with no rate (Boromir) reads as
its body, an untargeted instant as what `effectWorth` reads of it (Teferi's Protection, an
average card), and v1's own discard (`controller.ts`) is by its own rule.

### The wide attack (2026-11-15)

The BACKLOG had "a commander thrown into blockers for a token": Token Triumph's Emmara
attacking alone into untapped creatures, three times, in a two-player endgame. Read on its
board it was something else. By then her attack made two 3/3 lifelink Soldiers (Anointed
Procession, Dictate of Heliod), she traded with a 4/4 and was recast the same turn, which is
a fair line. What was wrong is what stayed home: seven 3/3 lifelink Soldiers and two more
creatures, against four untapped blockers and an opponent on 30.

The attack is built one attacker at a time (`hillClimb` from nothing), and an attacker that
is good only in company never gets in: one 3/3 sent at those blockers is blocked and killed,
so adding it scores worse, and so does each of the others. Rebuilt, Emmara alone ends the
turn at 63.5 by v2's own evaluation with v2 blocking; everything attacking ends it at 98.2,
the opponent on 7 and 21 life gained.

So the search also tries everything (each attacker at the defender its estimate likes best)
and climbs down from it, dropping the attacker that does worst while that scores better. The
crackback check is in every score, as it is in the first climb's.

**Checked against the real blocks.** Every score in the attack search is against v1's
blocks, and the more creatures an attack sends, the more that prediction can be wrong about.
The first version took the wide attack on its predicted score: over eight two-player games,
each changed attack judged by the round v2 then played from both, three were clearly better
(5, 10 and 12 points) and one was 26 worse: World Shaper's bot sent Braids and an Insect
token in beside Multani, v1's blocks let them through, and v2 double-blocked Braids and ate
the token. The wide attack is now taken only if it still beats the built one with the
defenders' own block search seated (`REAL_BLOCK_SIMULATIONS` each, `simulateCombat`'s
`seatFor`). With that, over twelve two-player games (119 declarations) five attacks change:
three better as before, one even, one 2.3 worse (four attackers on turn four, 7 life lost
over the round). Over five four-player games (89 declarations) two change: one 3.7 better,
and one in a game's last two seats, where Jeskai Striker's bot sent eight attackers and won
that turn; the old search, each of them blocked alone, had sent nothing. On the sample decks
a decision diff changed 1 of 12,888 decisions before the check was added.

Gate scenario "attacks wide when one attacker at a time is blocked and ten are not". Left: a
wide attack is all or drop-one-at-a-time, so "the tokens but not the commander" is found only
if dropping the commander alone improves it.

### Blocking with a token stack, and with lifelink (2026-11-15)

A game watched at the live clock (Token Triumph against Grave Danger, seed 22). On turn 25
Token Triumph, at 12 life and facing seventeen attackers with 39 power, cast March of the
Multitudes for nine lifelink Soldiers, then tapped eight of them to activate Nullmage
Shepherd twice (a Sol Ring and a Wayfarer's Bauble) and died to the attack with two blockers
up. Four things were wrong, each found by rebuilding the board.

**The block arithmetic counted no life gained.** Ten blocks stop twenty of the damage and
gain ten life in the same damage step (rule 120.3f), so the board was survivable: 12 life,
14 through, 10 gained. `damageThrough` returned only the 14, the crackback read as lethal
whatever stayed home, and `crackbackGuard` stands down when holding back buys nothing. It
now returns `gained` too, and `isLethal` takes it off. A spare lifelink blocker joins a block
for its life; a blocker a first striker kills gains nothing; and nothing is counted when
first-strike damage gets through, since that lands a step earlier. A player who can't gain
life isn't read.

**A token stack blocked as one creature.** A compacted stack is one entry in the block offer
with `copies`, and both bots took one token of it and called the stack used: v1's chump loop
chumped once and stopped, and v2's climb never offered a second token. So ten Soldiers in a
stack put one blocker in front of seventeen attackers. Now v1's blocks are built over units,
one a creature, a stack being as many as could matter (two for each attacker; one under
Lure, whose block takes the whole stack), so every pass of it (trades, gang blocks, free
blocks, chumps) can take a token each. v2's climb keeps a stack free until every token is
declared (its menace and gang pairs name one token each, where they named the whole stack).

**One block more is no better until enough are made.** With every block needed to live, each
single block added still loses the game, so a climb from v1's blocks stops. When the blocks
it built lose, v2 now scores the wide block (every attacker a blocker can take, the hardest
hitters first, by the least valuable blocker able to) and climbs down from it, taking it only
if we live. The same shape as the wide attack, and only asked when we're dying.

**A batch went round the tap guard.** With the three above fixed, the gate scenario passed and
the same seed, replayed, tapped the Soldiers all the same. On the real board there were two
artifacts to destroy, so the search also scored "activate it twice" as one candidate (a
batch), by the plain evaluation, which has no crackback term: each single activation had been
marked unsafe and the pair was taken. A batch now isn't built from an activation the search
marked unsafe, nor taken when it ends the turn dead to the crackback while a tap could matter
(`tapGuard`), unless passing ends it just as open (`passEndsOpen`): the rollout attacks for our
seat with v1's attack, and the first version of this check dropped Lathliss's pump before
combat for that attack (2 of 12,774 decisions in a diff, gone with the exception). The
planner's lines had the same hole until 2026-11-10. Replayed once more, the
bot keeps the Soldiers home, blocks with all of them, taps them for the Shepherd after blocks
are declared, and wins on turn 27 the game it lost on 26.

Gate scenarios "does not tap the lifelink blockers that keep it alive to destroy a Sol Ring"
(red with `isLethal` reading the damage alone) and "blocks with every lifelink Soldier when
the life they gain is what keeps it alive". Left: v1 doesn't count lifelink when it decides
how many chumps it needs, and the attack side's estimate of an opponent's blocks doesn't
choose blocks for the life they gain.

**Blockers tapped on the attacker's turn** (fixed the same day: step 1 of
`bot-next-steps.md`, our own seat in a priority rollout blocks by v2's block search, and the
scenario below is in the gate). The same seed replayed on the fixed
build died a second way. In Grave Danger's upkeep, at 15 life in front of 16 power, Token
Triumph tapped four of five lifelink Soldiers to Nullmage Shepherd for a Talisman; one chump
kept it alive on 6 by its own arithmetic, and Liliana, Untouched by Death shrank the fifth
Soldier. Rebuilt, the activation scores −85.4 and passing −88.9, both ending on 6 life: the
rollout's defender is v1, which chumps only to stay alive, so the Soldiers left home block
nothing there and tapping them is free. Asked for real, v2's block search would block with
more of them. The tap guard doesn't reach it either: it asks on our own turn, and about
lethal. Training scenario "does not tap its token blockers away in the attacker's main phase
for a Sol Ring"; what would fix it is a rollout defender that blocks the way v2 does, which
is the same open item as "an attack's blocks are predicted with v1's".

**The tap guard in every player's turn, and a chump that takes a blocker back** (2026-11-15,
both found by `bot:losses`, `bot-next-steps.md` step 4, and each rebuilt from a snapshot of
its game). *The guard*: `crackbackGuard` returned nothing outside our own turn, so a creature
tapped in one opponent's turn was never weighed against the opponents still to attack before
we untap. Grave Danger blocked with its last three untapped Zombies and tapped them to
Cryptbreaker in the same step, then died to the next player with no blockers. `crackback`
now reads whose turn it is: in another player's turn it counts that player while its attack
is still to be declared and the players between it and us, and nothing else (they have had
their turn). The guard is asked in every turn, after the candidates are listed (most windows
in other turns have none), and its dead-anyway branch (`survivesSwing`) stays our own turn's.
*The chump*: v1's blocks take a blocker each for value (a kill it survives, a trade, a safe
block) before the chump loop runs, so against a 17/17 and six 1/1s at 16 life all five
blockers killed a 1/1 and nothing was left for the 17/17. The chump loop now takes back the
blocker stopping the least, and chumps with the creature worth least rather than the first
listed. v2 starts its block climb from v1's blocks; taking a block off was just as dead, and
the wide block was tried only when longer than the blocks that lost, so v2 declared v1's.
It is tried now whenever it is a different declaration. Gate scenarios "does not tap its
blockers for a card in one opponent's turn with the next opponent's board lethal", "chumps
the 17/15 that kills it rather than kill five 1/1s" and "chumps the double striker its first
blocks left unblocked" (the last is v2's fix alone: a double striker is half its damage to
v1's count).

### The swing back, read in more places (2026-11-16)

Four changes from one night, each a place where the bot's search ended with its own turn and
something past it decided the right answer.

**Dead to the table is not dead to each player at it.** With every opponent together lethal
whatever stayed home (`deadAnyway`), the attack dropped all caution and took the first kill.
The crackback is now also read one opponent at a time in the order they act
(`opponentsOutlived`): the ones the bot lives through with its creatures home still have
their turns to play before the one that kills it, and an attack that leaves it dead to one of
them is unsafe (`diesSooner`). The same rule for the tap guard was built and taken out: no
position could be built where the bot would otherwise have tapped. Judged over 19 games it
changed one attack, so it rests on its gate scenario.

A screen of fresh seeds the same night (`bot:losses`, 24 games) showed the commoner shape:
"dead to the table" is a sum (the later opponents at their weights, two life in reserve),
and a seat dead by that sum to no single opponent was racing. So the crackback is also read
opponent by opponent, alone and to the last point (`opponentsLethalAlone`): an attack that
lets one opponent kill the bot alone who couldn't with its creatures home is unsafe. The
cautious sum is right for calling a board safe and wrong for calling it lost. An attack that
takes a player out is exempt: the first decision the judge showed this rule changing was a
kill on a player at 3 life that it forbade, and the kill was the better line.

**An answer is checked against the swing back.** A sacrifice, a trigger's target, a word as a
permanent enters: `bestDecision` now ranks an answer that leaves the bot dead to the
crackback below every answer that doesn't (`OPEN_ANSWER`), and above a lost game. The first
version had that last part wrong (exposed next turn scored below dead this turn, and an
edict took the creature that was the only blocker for a flier); a scenario holds it. None of
467 answers judged over nine games changed (`bot:judge --kind answers`, new), so this is rare
too.

**Riot's and unleash's choice is searched**, where every word menu asked as a permanent
enters was answered with its first option; and **a plan uses the one card of the library the
seat can see** (the top card under Future Sight's kind of permanent), where it used none.

**What didn't work:** aiming removal at an opponent's commander
(`docs/plans/bot-next-steps.md`, step 7). The lesson for the next rule of this kind is in the
largest loss: what the log measured ("a commander in play comes before big turns") was true
and still named the wrong target, because a commander removed comes back.

### Decks the bots had never played (2026-11-16)

The user asked for games on precons the site doesn't offer. Sixty-nine more Wizards precons
the pool plays exactly as printed became **tooling precons** (`engine/scripts/tool-decks.mjs`,
`data/tooling-precons.json`): seated by the `--decks` tools, read by scripts alone, never an
engine export, so no player is offered one. One game on each of 18 pods (`bot:losses`)
flagged 9 of 54 losses, against about one in ten on the usual pods, and two were causes the
starter decks never raise.

**Dead by the reserve is not dead.** `deadAnyway` asks whether the swing back kills with
`crackbackMargin` life kept back. That reserve is right for calling a board safe and it was
being used to call one lost, the third place this has turned up (the weights on later
opponents and the sum over the table were the first two, the night before). Doom Prevails, on
8 life with 6.5 coming through whatever it kept home, read itself as dead anyway, sent
everything to finish a third player, and died to the fourth's 11 power with no blocker; its
free creatures at home had it alive on 2. Three changes, one position:

- the board "holding back" is measured on is the one the **least attack** leaves (`held`):
  a goaded creature attacks in every declaration, so it is gone from home in every one;
- a seat dead by the reserve and alive to the last point is **on its last points**, and the
  attack to refuse is the one that leaves it dead outright (`loses`);
- an attack that takes a player out stays exempt from the opponent-by-opponent reading only
  while two opponents are left. With **one left**, that player has nobody else to swing at.

Judged on twelve games (`bot:judge --kind attacks`), the result is in `COMPLETED.md`.

**"Dead anyway" is checked against the swing played out.** The tap guard already asks a
simulation whether the bot lives through the swing back (`survivesSwing`, built for an
instant in hand). The attack declaration asked only the arithmetic. Keen Engineering, on 20
life in front of Giada's Angels, was dead on paper (28 through eight blockers) and alive in
its own simulation with every creature blocking; told "dead anyway", the attack sent two of
its fliers at a third player, and it died by 8. Now, where one opponent has the bot dead
alone on paper and the swing played out from the least attack says it lives, the attack the
search chose is played out the same way, and one it doesn't live through is dropped for the
least attack (`declareAttackersSearched`, `via: "held for the swing"`). Two simulations, and
only on such a board. Not for a seat dead to the sum of the table: there the played-out
swing seats the others at v1's attacks and would call nearly every board safe.

The same game shows a cause this does not fix: the guard let the bot spend its Aetherize
mana on Fall from Favor, because the simulation lived through the swing on blocks alone (on
3 life, three creatures lost). The guard asks whether a play still lives, not what the life
costs beside keeping the out (BACKLOG, "Bots").

**Poison is counted.** The combat arithmetic knew life and commander damage. A bot on 199
life read sixteen toxic Mites as 15 damage and died on ten counters. `damageThrough` now
reports `poison` (infect's damage in place of the life, rule 702.90b; a toxic creature's
total toxic value beside its damage, 702.164c), from a second pass of the same greedy blocks
made against poison, and `isLethal` reads it with the counters the player has. Every reader
of the arithmetic gets it: the crackback, a kill plan, the forced-block check, and the
screens (`bot:losses`, `bot:outs`). A defender dead to neither life nor poison alone but to
the two together, on different blocks, isn't seen.

Left open by the same screen: three seats died with a wipe or a fog in hand (BACKLOG, "Bots").

**The turn plan casts a payoff before what it pays off (2026-11-17).** A live game: on an
empty board with eight mana, Dragonhawk and then Garruk's Uprising, where a player casts the
Uprising first. Both orders draw one card there (cast second, the Uprising's own enters-draw
sees the Dragon), so nothing was lost that turn; but that draw has an intervening "if" (rule
603.4) and the other doesn't, and the plan had not weighed the orders at all. Its lines start
from the three best single moves, each scored with the turn passed after it, and a payoff
alone is the worst move in a hand of creatures: no line began with the Uprising. With only
the two cards in hand both orders were tried, scored the same to the last digit, and the tie
went to the Dragon. `payoffFirst` named the Uprising throughout, but since the audit's Q7 it
only wins ties in the one-move search. Now the plan's chosen line is played once more with
its payoff at the front (`replayLine`) and taken that way when it scores no worse and passes
the crackback check. Kept narrow on purpose: it reorders the moves of the line already
chosen, so it can't change which cards are cast, and costs one line. The same gap covers the
strictly better case (Dragon Tempest behind several castable Dragons). `bot:diff` took
`--decks` for this, the bench decks raising it once in six games.

**A plan's scores read the library's order, and the seat can't.** The first version of that
rule compared the two lines' values and was right only on a library of Forests. On the live
game's library the two orders ended with different cards in hand (a draw before an exile, or
after it), 0.4 apart for a land against a spell, and three library tops of four sent the
Dragon first again. A plan may not *use* a card of the library it hasn't seen (`unknownCards`),
but every line's value still counts whichever cards its rollout drew. For this rule, an end
that differs only in which library cards went where counts as the same (`sameKnownEnd`).
Lines chosen between by less than a card's identity elsewhere in the planner are still
chosen by the library's order: left open (BACKLOG, "Bots").

**A plan in progress isn't searched over while its own step resolves.** The decision diff for
the reorder disagreed once on the bench decks, and that one, read on its board, was a worse
turn: Aligned Heart went ahead of Caldera Pyremaw as intended, and the Dragon was never cast.
The Heart had gone on the stack under a cast trigger of ours. `holdPass` passes on a searched
cast when it is the one new object on the stack; with two, the window was searched, by a
search that can't see the plan, and it spent the Dragon's mana on Abrade in response and five
Lander tokens. `origin/main` does the same on a small board without any reorder; casting the
dear spell first had been hiding it. So while a step of the plan resolves and more of the plan
is to come, a stack of nothing but our own spells and abilities is passed on (`planResolving`).
The diff then shows the cost as well as the gain: where the old bot answered its own spell
with an instant or an activation (Thrill of Possibility, Idol of Oblivion's draw, a Rhonas
pump), the new one keeps to its plan and does those after, with whatever mana the plan left.
That is the plan's judgment against the one-move search's; the planner weighed those moves as
steps and put them later or left them out. Worth a `bot:judge`-style look if a deck is found
that lives on answering its own spells.

**The libraries' order is hidden from every decision (2026-11-17, the user's yes).** The second
misplay of that game showed how much the order had been deciding: one board, three library
orders, three different turns. Now `EvalBotController.act` answers on a view whose state has
each library's unseen cards in an order made up for the turn (`withHiddenCards`), keyed
by a hash of the turn, the seat and each card's id, so the real order cannot reach a decision
at all; a top card the seat can see stays; the rollouts' random numbers are a hash too. One
order a turn, not a decision: with one a decision the pass memo never recognised a board again
(its key is the whole state) and a plan read differently in each window. The planner's
`unknownCards` rule is unchanged: a plan still may not *use* a card it would only have drawn.
What this is not: sampling. One made-up order is one sample, and a decision can turn on it as
it used to turn on the truth; the difference is that it can no longer be right for a reason the
seat couldn't have.

**The other players' hands are hidden too, and the seat remembers (2026-11-17, the user: hide
the hands and teach the bots to remember; strength a mild concern beside playing as a player
does).** The same deal now covers each other player's hand: the hand cards the seat doesn't
know and the library cards it can't place are one pool, the hand dealt from it at its real
size. What v2 lost by it is small: its rollouts are combat-only by default, so an opponent's
hand reached a decision through a discard or a reveal it simulated, a next-turn look, or a
playing rollout, and a probe of Duress at two opponents (one holding the only spell) passed
without casting it under both readings. What it gained is the memory, which matters every
game: before, a seat that scried forgot what it had left on top, since the made-up order
covered everything but a top card in sight. `bot/seat-memory.ts` keeps, per seat, the hand
cards it was shown and the library cards it can place, from what its decisions show it and
how the libraries change between them; the engine's `publicStints` already says what everyone
knows. It errs towards forgetting. The pieces are in `docs/architecture/engine.md` under
`bot/`. Measured against the last build that read everything (`456b475c6`), one seat against
three: 33 of 112 (29.5%, 95% 21.8 to 38.5), level. The bench also found that a plan made on
dealt cards could name a card the game had put elsewhere, and throw at the table (a delve
naming a milled card, in the build that first hid the libraries); a replayed step and every
answer are now tried on a copy first.

Benched because every decision with a draw in it could move (`bot:ab`, one seat on the new
build against three on the old, bench decks, count budgets): 27 wins in 111 games, 24.3% where
even is 25%, 95% interval 17.3 to 33.1. Level: seeing its own library's order was worth nothing
measurable to the bot, so hiding it costs nothing and buys turns that don't change for no
reason a player could see. (The first eighteen games read 50%; it was at 25.6% by game 82. Read
a bench at a hundred games, not twenty.) The opponents' hands are the knowledge left, and
likely the part that is worth something.

### A mana rock that doesn't untap (2026-11-24)

A live report (kept game B8NWK, `docs/bot-misplays.md`): Basalt Monolith tapped on the bot's
fifth turn and never untapped, a seven-mana Boonweaver Giant in hand to the end. At the end of
the turn before its own, three lands spare, "{3}: Untap this artifact" scored the same as passing
to the last digit: the evaluation counted a permanent's mana from its definition, tapped or not,
and `untappedMana` is 0 because a land's mana untaps. This rock's doesn't.

`STUCK_MANA_SHARE` (`features.ts`): a tapped permanent with an unconditional "doesn't untap
during your untap step" of its own counts half its mana in `nonlandMana`. At the weight's 0.5
that is 0.75 for the Monolith: the untap wins wherever what pays for it untaps anyway, and
tapping the rock for a spell costs the same, well under a spell. Not a new weight, and not
`untappedMana` (which stays 0 for the reason on it); `earlyMana` keeps the full count, since at
6 a mana a tap on turn four would cost nine points.

It also fixed what looked like a second problem. On that board the Giant was castable through
Voltaic Key and Manifold Key at the tapped Monolith, a line two untaps deep that the search never
saw; now each Key's untap is a gain by itself, and from the game's own turn 24 and 28 positions
the bot plays both and casts the Giant. Mana Vault's upkeep payment didn't move (two gate
scenarios: paid with nothing to cast, declined when the {4} is the turn's spell).

`bot:diff` against the commit before, on the Ur-Dragon, Y'shtola, Giada and Ureni decks (the two
strong decks with a Mana Vault): 0 of 5,203 decisions differ over three games; the fourth was
stopped at the user's word. Nothing else moved, and those games never raised the Vault's case.

### A reveal read on one deal, and a deal that wasn't one (2026-11-25)

A live report (`docs/bot-misplays.md`): the Multiverse Reforged bot didn't use Jace, Multiverse
Architect's −3 ("exile another creature you control, reveal until a creature or planeswalker,
put it onto the battlefield") over several turns. In the deck's bot games it mostly did. On the
board where it didn't, the turn's deal of its library put Dack Fayden, Helping Hand first, and
his enters trigger gives three creatures away, so the −3 scored 15 under passing. Over ten deals
of that board the −3 ranged from −14 to +25 against passing's 6.7.

"One deal a turn" had a second fault: the deal's FNV-1a hash had no final mixing, and the card
ids set much of the order, so the same cards came first turn after turn. Dack led the creatures
in 42 turns of 200, a land was the top card in 26 (fair shares 12.5 and 2.4). A single sample
that repeats every turn is no sample at all.

- The hash ends in murmur3's finaliser.
- A move that reveals from our own library (`reveal-until` of ours, discover, a spell's
  triggers too) is scored over five deals of that library alone, at the median
  (`EvalBotController.typicalDeal`): four simulations more per such candidate, and none
  elsewhere. The turn planner does the same for such a move later in a line
  (`TurnPlanHooks.redeals`), after which "cast Jace, then −3" stopped losing to "cast Jace,
  then +1". Averaging every line over several deals, which the BACKLOG item on what the bots
  still know names, stays undone.
- The `libraryTop` feature forgets remembered places after a `library-shuffled` in the line.
  The new deals showed a shuffle could leave a remembered card just under the top and read as
  known.

`bot:diff` against the commit before, six bench games: 29 of 11,103 decisions differ (0.26%),
every one of a kind that reads a dealt card (cycle or pass, a tutor's pick, Will of the Jeskai's
draw five), in both directions. On the deck's own table (Multiverse Reforged, Reign of Dragons,
Draconic Destruction, Quick Draw; four games, against 2627a1550), before the planner's part:
71 of 7,337. One was Jace's +1 played where the old build fired the −3, which is what found the
planner's single deal. After it: 44 of 6,768, none of them Jace's. Leyline Dowser's "mill a
card" is 17 of them, 11 passing where the old build milled and 6 the other way. That is a
top-card read too, and one deal still decides it, as it does draws.

### Waiting for the later window (2026-11-25)

A player's report, of the Bracket 4 decks: the bots take instant-speed actions "immediately".
Krenko tapped in the upkeep before the turn's Goblins were cast, counterspells fired at the
first spell, and removal spent on something that wasn't yet a problem, with the next player's
bigger one unanswered. All three came out on boards, and for the reason the holds above
exist: a rollout passes our own seat and a card in hand is an average card, so whatever an
action does now is a gain over waiting, and nothing shows what waiting would have had.

Where waiting is free, it is now the rule:

- **An ability at any cost waits for the main phase** (`holdsManaForMain`, which held mana
  alone). In our own upkeep and draw step, and in our main phase while only our own abilities
  are on the stack, a tap, a sacrifice or a counter is spent before the turn's plays are on
  the board, as mana is. Krenko, Mob Boss was tapped in the upkeep for three Goblins with two
  more in hand, and again over Impact Tremors' trigger from the first of them. From an empty
  stack in the main phase the turn's plan already casts first. Only a condition on the step
  ("activate only during your upkeep") lets an ability out.
- **An instant waits for a plain body to attack us** (`removesTooLittle`,
  `INSTANT_REMOVAL_FLOOR` 15). A creature with no ability but keywords (`plainBodyWorth`)
  is a problem only once it is pointed at us, and an instant can answer it then. While any
  opponent holds a card, such a creature below a Craw Wurm isn't a target for an instant
  unless it is attacking us or something of ours. Attacking another player it is theirs to
  answer, and the old exception for any attacker is now for one attacking us. A creature
  with an ability keeps the old floor and the search: Zulaport Cutthroat and Goblin
  Electromancer are still shot for what they do (two gate scenarios said so when the first
  cut held every creature below the floor).
- **The blocker in the way of a kill is still removed** (`clearsTheWayToKill`, v2). A removal
  the floor holds stays a candidate on our own turn before the attack when our ready
  creatures have the power to end the target's controller, counted only if that player is
  dead at the end of its rollout (`mustKill`, as a pump on another player's attacker is).
- **A counterspell lets a plain body below a 4/4 for five go by** (`COUNTER_BODY_FLOOR` 12),
  under the same conditions as the mana value floor: Counterspell, and Force of Will with a
  card pitched to it, went at a Centaur Courser with four cards in each opponent's hand.

Seven gate scenarios, the Krenko pair, the held Swords, the Counterspell and three that hold
what the rule mustn't cost (the 3/3 that attacks us is exiled, the one attacking another
player isn't, the blocker before a kill is). Three games watched on the strong decks before
the change (Y'shtola, Krenko, Edgar Markov, Pantlaza at the live clock) had ten removal and
counter casts between them, eight at commanders and engines and two at Goblin Trashmaster, so
the floors move few decisions on real lists: what they stop is the vanilla body and the token.

**A counterspell isn't cast for what casting it triggers** (the same day,
`castForItsTriggers`, v2). With Y'shtola, Night's Blessed out, Force of Will with a card
pitched, Fierce Guardianship and Rewind went at a Cultivate and a Harmonize that the same
board without her let by: her trigger (2 at each opponent and 2 life, for a noncreature spell
of mana value 3 or more) outscored the card and the `answers` reserve. The trigger comes with
any later cast too, at a spell worth the card, and no rollout shows that cast. So a
counterspell (`isAnswer`) scored while a permanent of ours has a "whenever you cast" trigger
(`isCastPayoff`) is played out once more with our own triggers from the cast taken off the
stack (`simulate.ts`'s `simulateWithoutOwnTriggers`: dropped by hand from the throwaway copy,
a what-if and never a state a game reaches), and dropped from the candidates when that bare
cast scores no better than passing. Not when the triggers end an opponent the bare cast
leaves alive. On twenty boards (four counterspells at five spells) the answer with Y'shtola
out is now the answer without her at every one. Three gate scenarios: Force of Will held
from a Cultivate, Rewind still at a Craterhoof Behemoth, and Rewind at a Cultivate with an
opponent on 2. v1 has no such weighing and is unchanged.

Not built, in `BACKLOG.md`: the same for removal (Anguished Unmaking for the trigger), and
the other instants that could wait for the end of the turn before ours (card draw, a
creature with flash).

### A creature handed round the table, and mana that costs a creature (2026-11-28)

A friend's notes on the bot playing their Slicer deck, checked on 53 kept games
(`docs/bot-misplays.md`). The three that cost most were all a read by controller or by
keyword where the card's own text says more, and none was a weight:

- **A handed-round creature is an engine for its owner** (`features.ts`'s `roamRate`, in
  `valueEngines`). Slicer, Hired Muscle attacks on every other player's turn; the evaluation
  counted it as its owner's body and as a threat to the others, and nothing for those attacks.
  So Slicer's Vehicle face, which converts only by dealing combat damage to a player, was sent
  at whoever the table arithmetic preferred, blocker or not: a dead 2/2 outscored the
  conversion. Now its combat damage, twice with double strike, on each opponent's turn, at four
  life a card under the engines' cap, and nothing with one opponent left (handed over then, it
  attacks us). It counts for an opponent's roamer too, which is the same card being worth
  answering.
- **A permanent of ours another player holds is ours to help** (`handed-round.ts`'s `lentOut`).
  `opponentPump`, the rule that an opponent's creature is helped only while it attacks someone
  else, and the target ranking both read the controller, so Welding Jar never regenerated a
  Slicer handed over for the turn. `onLoan` already said the mirror for harm.
- **A sacrifice can be mana** (`controller.ts`'s `sacrificesFodderForMana`, a third source for
  `handManaLine`). The payer leaves an untapped "sacrifice: add mana" ability to the player, so
  Skirk Prospector, Phyrexian Altar and an Eldrazi Spawn made nothing for a bot. Taken by hand
  now, under the hand-mana test, while the fodder is a token or a creature card of mana value 1
  or less. Its fodder is there every turn, where a Spirit Guide is one card, so it asks more:
  the land drop comes first, and the spell has to be bigger than any castable without it. One
  activation a source a look, so a Prospector with three Goblins still makes one mana.

Six gate scenarios, each failing with its fix taken out where a silent pass was possible (the
Welding Jar board passed by accident until the Slicer in it was really held: a controller
written straight onto the object is undone by the next recompute, so a held permanent in a
scenario needs its `controlEffects` too).

A decision diff on the first cut (the friend's list beside Krenko, Edgar Markov and Giada, four
games stopped between turns 9 and 33) had eight disagreements. Four were the Vehicle aimed
again: the one read on its board went at the player with no creature where the old bot chose
one with an untapped 2/2, and another at a player where it chose a planeswalker, which converts
nothing. One was an opponent now blocking the Vehicle, which stops the conversion, and one a
player holding Slicer who sent it and its own attacker at different players (not read). One was
the Prospector sacrificed to recast Slicer where the old bot put Tenza, Godo's Maul on a board
with nothing to carry it but the Prospector. The eighth was the fault the two
extra conditions above fix: Edgar Markov's bot fed Phyrexian Altar before playing its land. Not
run again after them. Whether to hand Slicer over, the question the new worth could most have
bent, was answered as before at all 102 of its askings in fourteen kept games.

The other six notes, the same day, each a rule or a read where the evaluation had no way to
know (`docs/bot-misplays.md` has the positions, and what each leaves):

- **A planeswalker that stays to work keeps its last counter** (`staysToWork`,
  `spendsLastLoyalty`). The friend's rule, taken as given and no wider: no ability adds
  loyalty, and it does something by staying. `loyalty` still prices such a planeswalker by its
  counters alone; a standing worth for its static was looked at and left, since it is a change
  to every planeswalker's price for a fault in 34. A candidate kept only for a kill it didn't
  make is now told to `trace` with no board: told with one, it read to `bot:fit-scenarios` as a
  move the search had scored above the pass it took (`scenario-fit.test.ts` caught it).
- **A source whose tap has another use pays last among equals** (`ManaSource.otherUse`). In the
  payer, which already ranks by what the rest of the hand needs: the new key sits after that
  need and before "fewest colours". A first cut as a tie-break in `Game.manaSources` did
  nothing, because the planner pays generic with colourless-only sources first whatever their
  order; that rule is what tapped Homeward Path before every Mountain.
- **A flash permanent its own upkeep takes isn't a permanent** (`goneAtOwnUpkeep`). Only with
  flash: Goblin Boom Keg has to be cast in a main phase to do anything, and counts as before.
- **A damage keyword rides a pump that waits for blocks** (`damageKeywordRider`).
- **A permanent that taps to answer an attacker is worth something untapped** (`shields`, a
  new term at 2.5; the champions carry it at 0). It is read as of a swing back's start
  (`readAsOf`), or untapping at the end of the very turns it was for would give its price
  back. The swing back itself still plays no answers, which is what is left of this one.
- **A redirect is an answer** (`isAnswer`). Tried first as a floor on removal at a mana rock
  and dropped: through round five `earlyMana` wants the rock dead, and the complaint was the
  answer spent, not the rock killed.

## Watching live games for

Moved from BACKLOG (2026-10-04; the last four on 2026-10-09): each of these is open only until
a live game shows the problem, at which point the in-game Capture button turns it into a
scenario that can decide it.

- **Watch the wraths since `threat`.** With the threat term (2026-09-27) v2 casts more
  sweepers: in six four-player games, Cleansing Nova three times (at 33, 19 and 5 life) and
  Blasphemous Act over recasting its commander, and a turn-7 Magmaquake over Thunderbreak
  Regent. At low life that's right; at 33 it's a judgment call. The gate's "wraths when far
  behind" and "keeps its own winning board" hold. If a live game shows a wasted wrath, capture
  it: the scenario is what would say whether `threat` needs a cap or a sweeper needs pricing.
  Since `drawEngines` 4 (same day) Cleansing Nova's artifact-and-enchantment mode and removal
  go after opponents' draw engines too, and one edict took the bot's own commander (Emmara)
  over Mentor of the Meek, a judgment call worth capturing if it recurs.
- **Pumping an opponent's attacker: how often, now that it's ruled.** The user's rule
  (2026-09-27, `EvalBotController.opponentPump`): help an opponent's creature only while it
  attacks someone else, and then with help that ends at end of turn, on a creature goaded by
  us, or — lasting help — only when it kills the player attacked. Temporary pumps on someone
  else's attacker (Kessig Wolf Run, Unleash Fury) remain allowed and still cost mana the
  evaluation can't see (`untappedMana` is 0): if they come up too often in live games, capture
  one — the scenario says whether they need a price.
- **The rollout still can't see our own later spells — tried, level.** Pumps wait for combat
  and the upkeep's mana waits for the main phase (`wastedNow`, `holdsManaForMain`), but inside a
  main phase or combat the default rollout passes at every window, so v2 can't see what a spell
  it hasn't cast yet would have done with mana it spends now. The `"acting"` rollout policy
  (2026-09-28, `simulate.ts`) lets our own seat play the rest of its turn as v1, with ties
  against passing going to acting (without that the bot put its plays off — tested). It sees two
  Grizzly Bears over one Rumbling Baloth with four mana, but benched **level**: 26.0%
  [21.8, 30.6] against three default v2s over 400 four-player games (`bot:bench
  --candidate-options '{"rollout":"acting"}' --opponent shipped-2026-09-27c`), with 23 games
  timing out at 300 s. Opt-in, not the default. Worth another look only with a cheaper v1 in the
  rollout or a reason to expect a different result.
- **Big boards under count budgets.** Seed 50's turn 40 (73 permanents, `bot:replay --from`)
  takes 258 s (705 before 2026-09-27's fixes), and an ordinary four-player game's first 40
  turns 10.5 s (13.1 before the last two). Profiled after them, what's left is the engine's real
  work: state-based actions folding every permanent's characteristics each check
  (`stateBasedGraveyardMoves`, ~13%), the characteristics fold itself, and cloning states for
  the search (~9%). Tried and dropped, each measured at nothing: a per-region cache of condition
  answers (116 hits in 58,000 — a region lasts one event), deferring conditional trigger grants
  in the scan (under 2% once filters read types lazily), and a shared mana scan for casting
  (0.3% of an ordinary game). Live rooms stop at 300 ms, so this is the bench's time limit and a
  thinner search, not a hang. A second shape, deep stacks rather than wide boards: seed 313 of
  the 2026-10-02 A/B bench timed out on Jeskai's spell engine (Veyran doubling triggers,
  Archmage Emeritus, copies of its own spells) — 73 items on the stack and ~110 permanents on
  turn 42, each decision 5-30 s because every simulation resolves the whole stack. All seats
  there were the old build, but nothing since makes the new one cheaper on it.
- **More deck biases.** `engine/src/deck-bias.ts` (`docs/plans/deck-biases.md`) lets a
  commander's deck aim effects the other way and value its own board differently; Teval was the
  one entry until The First Sliver's (2026-11-24, from its builder's guide: its hands kept on
  their lands, and its key card priced by the zone it is in, so the commander is cast for the
  cascade and the card fetched back). Add one when a live game shows a deck's bot playing
  against its plan, with a gate scenario that fails without it. Kinds not built: what a deck
  fears across the table (an attack tax, for a combat deck), attack eagerness, and opponents'
  biases (milling an opponent's Teval still reads as neutral to us).
- **Fewer 1/1 tokens made since `smallTokens`** (2026-10-04): `bot:diff` showed March of the
  Multitudes, Raise the Alarm and Dawn of Hope's activation passed over for other plays. Watch the
  token decks (Token Triumph is on the bench); a token payoff on the board isn't priced yet.
- **Shiko or the other spell, when only one fits** (since the chained-spells change, 2026-10-04):
  with a cast payoff in reach the priority search rolls our turn out as v1 (`"acting"`), and where
  only one of Shiko and another spell is affordable it now often casts the other (16 times in 12
  games, `bot:diff`), where the old search cast Shiko. Bench level; worth a scenario from a live
  game before changing it. `payoffFirst` (2026-10-08) tries a spell-count payoff first, which
  may have settled it.
- **The bot plans on a hand it made up for each opponent** (since `withHiddenCards` took the
  hands, 2026-11-17): the hand it imagines is a deal from that player's own unseen cards, new
  each turn, so it may play round a card the player doesn't hold, or into one they do. What
  it saw it keeps (a looked-at hand, a bounced card). If a bot seems to know a hand it was
  never shown, or forgets one it was (a Peek, a Telepathy that left), capture it.
- **The bot no longer knows how its library lies** (since `withHiddenCards`,
  2026-11-17): its rollouts used to draw the real next card, so it sometimes held a play for a
  card it "knew" was coming, or made one because of it. It now plans on an order made up for
  the turn, and will sometimes plan around a card that isn't on top. If a live game shows a
  turn that only makes sense for a bot expecting a particular draw (a cantrip cast into
  nothing, mana held for a card it doesn't have), capture it: the scenario says whether one
  made-up order is too confident and several should be averaged.
- **A plan kept while its own spell resolves** (since `planResolving`, 2026-11-17): with more
  of its turn plan to come, the bot no longer answers its own spell and its triggers (an
  instant cast over them, an activation). In the decision diff that meant Thrill of
  Possibility twice not cast in a turn whose plan spent the mana on a Dragon and a Signet. If
  a live game shows an instant or an ability the bot should have used in that window and
  never got back to, capture it: the scenario says whether the planner should price that move
  as a step, or the rule needs an exception for moves that cost the plan nothing.
- **Haste enablers in the crackback** (2026-10-05, low): `combat-math.ts`'s `crackback` sees only creatures on the board; haste decided 10 of 70 crackback deaths, and an opponent's visible enabler (Swiftfoot Boots, Anger in a graveyard, Dragon Tempest, Crashing Drawbridge) raised the death rate about a point, inside the noise. **Measured again and tried, 2026-11-15** (`bot-next-steps.md`, step 6): on the upgraded decks an opponent showing an enabler went 5 or more over its board's projection in 33% of its attacks against 18%, so 8 was added to the grown crackback for each such opponent; judged over twelve changed attacks it was two better, five worse and five even, a death avoided for a death caused, and it was taken out. Closed: the attack not made costs what the margin saves.
