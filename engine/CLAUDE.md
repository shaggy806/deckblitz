# engine/ — the rules engine

A TypeScript library, ESM + NodeNext (relative imports need `.js`). No I/O, no UI: a pure state
machine driven entirely through `Game.dispatch`. Read `ROADMAP.md`'s *Architecture constraints*
before changing it, and `src/cards/AUTHORING.md` before authoring a card.

**Full per-file detail: `docs/architecture/engine.md`.** It has an entry for every module below
(what it owns, its vocabulary, and why it's shaped that way) plus every engine command in full.
Read a file's entry before changing that file; you don't need the rest.

## Rules that aren't obvious from any one file

- **`Game` (`game.ts`) is the only writer of `GameState`.** Everything else is pure over state:
  selectors, `mana-payment.ts` (returns a plan and never applies it), `combat/`, `decisions/`.
  `GameState` is one plain, clonable tree: no class instances, `Map`/`Set` or functions in it.
- **Every player decision is a dispatched action**, never a synchronous callback. Each of the
  35 kinds is a module under `decisions/`, registered in total `as const satisfies` tables, so a
  new kind fails the build until it's wired everywhere (`docs/plans/decision-registry.md`).
  **Nothing under `decisions/` imports `game.js`, and `state.ts` imports nothing from
  `decisions/`** (real ESM cycles). `defineDecision` is in its own file for the same reason.
- **An action names the player it's for, not who pressed the button.** One player can make
  another's decisions (rule 723, Master Warcraft): `player-control.ts` says who answers (`Game`'s
  controller loop, the server's seat check and `viewFor` read it), and nothing in the rules does.
- **Rules accuracy is mandatory.** Match the Comprehensive Rules and cite the rule number;
  known gaps are listed in `BACKLOG.md` under "Engine rules gaps", one line each, with the
  detail in `docs/engine-gaps.md`.
- **Acting on an object needs it to still be the same object** (rule 400.7): check
  `zoneChangeCount`/stints. A permanent that left is read through its `lastKnown` snapshot
  (603.10a, 608.2h). Simultaneous leaves, graveyard leaves and entries are each one event
  (`withLeaveBatch`, `withGraveyardLeaveBatch`, `withEnterBatch`).
  One instruction over several objects goes through `allTogether` (`effects.ts`): several destroyed are
  destroyed as a wipe's are, what would save each settled before any goes (`drainPendingDestruction`),
  and several that leave another way are each remembered before any does (`snapshotLeaving`).
- **`moveObject` is the single zone-transition function** and returns whether the move
  happened. It can defer a commander's move (903.9b) or refuse a card that can't enter. Its
  `under` is all an entry under another player's control needs: handing the permanent over after
  the move announces a change of control that never happened. Nor is anything else about how a
  permanent enters done after it: each choice is asked before the move (`askEnterChoice`, rule
  614.12a), and every counter it enters with goes in with it (`EnterOptions.counters`, 614.12),
  never by an `addCounter` once it's there.
- **A player who has left the game still has permanents on the battlefield list.** Rule 800.4a
  removes what they own; the engine leaves it where it was, to be seen, and inert (`Game.inGame`:
  state-based actions skip it, `matchesFilter` finds none of it). So no scan may read a
  permanent's static abilities straight from the registry: in `game.ts` they come through
  `Game.ownStatics(object)` or `staticsOfSource`, which have none for such a permanent
  (`test/left-game-statics.test.ts` holds the file to it, after Gisa, Glorious Resurrector went on
  exiling creatures once its owner had lost), and a scan in another module skips a source whose
  controller `hasLost`. Nor may a count, an offer or a turn-based act that asks the list no filter
  reach one, nor a choice from a graveyard or exile one of their cards: it asks `inGame`
  (`test/card-check-whose.test.ts`; proliferate offered them, and Curse of Leeches waited on its
  departed player as day came). What an effect asks *about* "that player" once they have left is read as
  they last were, and what a player did stays done (rule 800.4i): `asLastInGame` puts their board back
  for a read, `resolvePlayerRef(ref, ctx, true)` and `playersCountedInScope` name them
  (`test/card-check-gone.test.ts`). One exception, inside `ownStatics`: what dies in the state-based
  check a player loses in died in the same event (704.3), so their Rest in Peace still exiles it.
- **A permanent that lost its abilities can have one granted since** (rule 613.7), so
  `hasLostAbilities` is asked only before its own *text* is read. In `game.ts` that is before
  `Game.ownStatics`, never before `staticsOfSource`, which leaves out what is lost and keeps what
  was granted later (Bewitching Leechcraft on an Elk Oko made). A scan elsewhere skips the printed
  statics alone and still reads `grantedStatics`, which judges each grant against the loss. A use
  remembered by a static's place in the list takes it from `Game.staticPlace`, which a loss
  doesn't move (`test/code-read-statics.test.ts`).
- **A spell's or an ability's "if" names its "you"** (rules 109.5, 113.8): it's asked through
  `Game.conditionMetFor(you, source, …)`, `you` whoever casts, activates or controls it. Its source
  may be another's by then: taken in response, back with its owner, tapped under Piracy, an
  opponent's card being cast. `staticConditionMet` of a source alone is a static ability's, whose
  "you" is its permanent's controller now (`test/card-check-whose.test.ts` holds `game.ts` to it).
- **Token stacks.** One `GameObject` with `stackCount` can stand for many identical tokens.
  **Anything that counts permanents counts a stack as every token in it** (`permanentCount`,
  `weightedMatches`). Anything that singles one token out splits it off first (`splitOneFromStack`,
  targets at `lockInTargets`), and a split-off token folds back once it's identical again
  (`refoldSplitTokens` whenever nothing is waiting, `recompactTokens` at cleanup) — a stack is
  a representation, so neither may change a result. An effect that reads the tokens it made as a
  set (`readsCreatedTokens`) keeps them out of older stacks until cleanup. Combat wakes a stack into one object per token
  (`materializeStack`), or only a declaration's `count` of them (`combat/stack-counts.ts`).
  A stack's damage is one `damage-dealt` from `sources` tokens, each dealing `amount / sources` alike:
  read that wherever one source's damage is asked.
  A token whose static adds up, or is said of others than itself, isn't stacked
  (`static-adds-up.ts`): a stack's statics are read once.
  Loops that mint one real thing per unit stop at `Game.MAX_EFFECT_INSTANCES`.
  **One ability object on the stack can stand for many too** (`abilitiesStoodFor`): copies that each
  resolve (`stackCount`), firings that resolve at once (`stackMultiplier`), and a +1/+1 counter that
  every token of its source puts on itself (`eachToken`, Nesting Dovehawk: a thousand tokens that each
  hear a thousand). What is done to one of them splits it off (`splitOneAbility`), and a token split
  off its stack takes its own abilities along (`splitOwnCounters`). A trigger that does something to
  "that creature", one of a stack, wakes the stack as it's placed, each token with its own
  (`PendingTrigger.eachOf`); tokens made by several at once are made one after another where they are
  few (a doubled trigger) or anything could tell (`wakeScaled`). To each token the rest of its stack is "another" (`leftOutAsItself`,
  `eventMultiplier`), and a token split off has the turn's record of its stack (`splitOneFromStack`).
- **What happened this turn, last turn or this game lives in the journal** (`journal.ts`,
  `GameState.journal`), never a new `*ThisTurn` field: a new question is a `JOURNAL_VIEWS` word, a
  `TURN_STAT_READS` row or a `journaled` filter clause over the kinds already recorded, and a new
  kind is recorded in `Game.recordJournal` (or through `Game.journal` at the act), each object
  kept as it was. Not `eventLog`: bot simulations empty it.
- **A new trigger event is a `TRIGGER_EVENTS` row** (`trigger-events.ts`, the generic
  `{ on: "event" }` member), not a new `TriggerSpec` kind, unless it has rules of its own (look-back,
  batching, combat or damage records). "For the first time / Nth each turn" is the timing wrapper
  every trigger takes (`firstTimeEachTurn` / `nthEachTurn`), counted from the journal in
  `Game.timingCount` — never a per-kind flag; a kind it can't count yet goes in `timingCountable`.
- **Computed-value cache** (`characteristics.ts`): wrap new read-only hot paths in
  `withComputedCache`, and never let a region span a mutation without `invalidateComputedCache()`.
  `MTG_CACHE_CHECK=1` on the fuzzer verifies it. A few lists are also kept *outside* a region,
  per mutation epoch (`boardScan`, `staticAbilityLosses`, and `boardIndex`: which permanents have a
  given static, one replacing a given event, a note or something attached, all in one walk; a scan
  made at every event walks it, `Game.bearing` or `sourcesBearing`, not the battlefield): the epoch moves in
  `invalidateComputedCache`, and through `noteStateMutation` after every effect instruction and
  dispatched action, so a write `Game` makes anywhere else (and any a test makes by hand) must
  call one of them before the next read. `emit` skips the trigger scan for the two priority
  events: nothing may trigger on them (`trigger-scan.test.ts`). A bot's look-ahead also keeps
  computed values across changes that leave what permanents are alone: `change-kinds.ts` lists what
  each condition, filter clause and count reads, and one it doesn't list reads everything, so a new
  one is safe unlisted.
- **Clear a field of an object, player, turn or the state with `unset`, never `delete`**, and ask
  for it with `=== undefined`, never `in` (`state-shape.ts`: every record keeps one fixed form,
  which is what makes copies quick to read).
- **`defineCard`'s object literal stays under 128 entries.** At 128 every definition silently gets
  a hidden class of its own: the pool imports 4x slower and play 40% slower. A new field most
  cards don't set goes in `rareCardFields` (`test/card-definition-shape.test.ts`).
- **Every P/T, type or keyword read goes through `computeCharacteristics`** (the layer fold) or
  its cheaper layer-4 reads (`effectiveTypes`/`effectiveSubtypes`). Subtype questions use
  `subtypes.ts`'s `hasSubtype`, never `includes` (changeling).
- **An object's definition is looked up by one of two names** (`state.ts`): `printedCardName`
  for its name, cost, colors, types and P/T (a copy's, layer 1), and `rulesTextName` for
  anything its *text* says — abilities, keywords, statics, `copyOnEnter` and the rest — which
  is another card's after an exchange of text boxes (layer 3, rule 612.5 — Deadpool). An
  ability read through `printedCardName` is a bug that only an exchanged permanent shows.
  `GameObject.cardName` is neither: a two-faced card keeps its front there, whichever face is up.
- **What is remembered of an ability is kept by the text it's of and its place there**
  (`Game.ownAbilityPlace`, `state.ts`'s `ownTextOf`): a use this turn or for good, the modes
  chosen, how often it resolved. Never by its index alone: another copy effect's abilities are
  others, even of the same card (rules 602.5c, 607.5; `GameObject.copyAt` is when it began), and
  so are the other face's. What a copy effect's abilities have exiled "with it" is theirs alone
  too (`exiledWithAs`).
- **What a cast does is read through `cast-text.ts`**, never `def.effect` alone: a half, the modes
  chosen, overloaded or cleaved, kicked, fused, spliced (`castEffect` for the rules; `offerTexts`,
  `actionTexts` and `stackEffectOf` for the bots). A new way to cast that changes the text goes there.
- **A replacement says what happens through one `instead`** (`replacements.ts`): `{ effect }` (the event never happens, 614.6), `{ modify, also? }` (it does, changed), `{ prevent }`, `{ redirect }`. A resolved one is an `ActiveReplacement` on one list, `GameState.activeReplacements` (the `replacement-effect` and the `prevent-damage` family make them), with the shared `Expiry` and `next` / `left` for shields. Don't add a per-event amount field or a new resolved-replacement field on `PlayerEffect`.
- **A combat requirement or restriction is one `CombatRule`** (`combat/rules.ts`): a word where it has no parameters (`"cant-block"`), a record where it has any (`{ kind: "cant-attack", at, unlessDefender }`), kept in `StaticAbility.restrictions`, `PtModifier.restrictions` or `PlayerEffect.combat`, made by the `restrict` effect, and read through `restrictionsOf` and `recordsOn`. Don't add a static field for a new kind of "can't" or "must" (goad, a whole-declaration cap and permissions stay as they are; theme 11's note says why).
- **Mana has one read each** (`mana.ts`): what was spent is `GameObject.manaSpent`'s `SpentMana` units (a spell's; an activated ability's on `lastKnownRefs.manaSpent`) read through `spentManaCount` by `CardFilter.manaSpent` and `{ manaSpentOf }`; what a tapped permanent makes instead is a `ManaProductionRule`, read by `Game.manaProductionRules`; losing mana is `Game.loseUnspentMana`. Don't add a parallel field per question, or a new reader of the pool.
- **A coin flip or a die roll is a record** (`random-results.ts`): `FlipLanding` and `RollRecord`, on the `coin-flipped` / `dice-rolled` events and the journal's `flipped` / `rolled` entries, read by `thisWay: "flips-won"` and its fellows and the `{ roll }` amount; replaced at the one place each happens (`would-flip-coin`, `would-roll-dice`), and a die shifted after the roll there too (`shiftsRoll`: the roll waits on the question, its `RollThen` carrying on once final; each die's result is `dieResults`). One draw from `RandomSource` per coin or die actually thrown. Don't add a "last result" field, or a private flip loop: "until you lose" is `flipUntilLose`, a `repeat`.
- **A permission to play a card from somewhere is one record** (`play-permission.ts`): `PlayTerms`, kept as a static's `mayPlay`, a `PlayerEffect.mayPlay`, a card's `playPermission` or its `mayPlaySelf`, and read only through `Game.playOptions`, so a new rider works from every zone. Don't add a zone-specific field, or a new `*FromGraveyard` static.
- **Which offer a cast is, it says in one place** (`actions.ts`'s `echoedChoices`): each way to cast a spell is an offer of its own, and a cast that leaves that offer's field out is another of them, or refused. A new way to cast adds its field there, and in the client's two lists (`App.tsx`), never in one bot or the fuzzer.
- **A spell takes one alternative cost** (rule 118.9a): `game.ts`'s `PAYS_MANA_COST` says of every `CastVia` whether it has the mana cost's place already, and the offers and the check both ask `Game.paysManaCost`. A keyword whose cost a card may be cast for goes in `Game.keywordAlternativeCosts`, and so works from wherever the card may be cast. A cost that exiles cards from the graveyard goes in `Game.routeToll` or `ownTolls`, so that no card pays two (118.3). Don't list `via`s in a check of its own.
- **What says something of "a spell" is asked of the spell the cast would be**, under `Game.asSpell` (its face, prototyped, bestowed; rule 601.3e), never of the card as it lies in the hand.
- **What a permanent becomes is one patch** (`characteristics-patch.ts`): the `become` effect (`target` or `filter`) for "becomes", "loses" and "gains types" in every wording, a copy's `CopyExceptions`, an `EnterTypes`, and the `TypePatch` / `ColorPatch` words on a static, all turned into modifier fields by `patchModifier`. Don't add a new effect kind or a parallel field for a new change of characteristics: add it to the patch.
- **Attaching is one effect** (`attachments.ts`): `attach`'s `attachment` says what (an `ObjectRef`, `{ all }`, `{ choose }`) and `target` where (an `ObjectRef`, a `{ player }`, `{ among }`), asked in that order; `unattach` takes the same `attachment`. Legality reads the permanent as it is through `Game.attachmentKind`, never its printed subtypes. Don't add a field for a new way to name either end.
- **A keyword with a cost is a value** (`keyword-values.ts`): a static grants it through `grantsToHand.keywordValues` or `grantsToSpells.keywordValues`, read through `Game.handKeywordValues` and `Game.spellKeywordCosts` beside the printed field. Don't add a `grants*InHand` field for a new keyword. A keyword printed as abilities (vanishing, soulbond) stamps them `keywordOf`, so a copy can read and lose it.
- **What a delayed ability waits for is one `at`** (`delayed-at.ts`): a step is `{ step, whose?, which? }`, read into a `DelayedStepWatch` as it's set up and answered by `delayedStepFires`; a "whenever" watch has one `until: WatchDuration`; any delayed ability takes one intervening `if`, read through `Game.delayedIfHolds` where it would trigger and on resolution. Don't add a string timing, a `*Of` field or a duration flag.
- **"Can't" is one record** (`prohibitions.ts`): a `Prohibition` with an `act`, on `StaticAbility.prohibits` or in the `prohibit` effect (a timed static, its players and objects bound), read through `liveProhibitions` and the gate helpers. Don't add a `cant*` static field, a `PlayerEffect` field or a turn-wide list for a new thing that can't be done: add an act and a gate. (`cantBeSacrificed`, regeneration, detain and `cantBeCountered` stay where they are; theme 3c's note says why.)
- **`"sideEffects": false`** holds only because no engine module does anything at import time
  but define things. Keep it so, or every page ships the whole card pool.
- **The client imports `engine/client`** (`src/client.ts`), never the barrel. It must not start
  exporting `BUILTIN_CARDS`, `POOL_CARDS`, `TOKEN_CARDS` or `createDefaultRegistry`. A page that
  runs a game imports **`engine/local`** (`src/local.ts`) instead, bundled with
  `engineLocalPlugin()` (`engine/local-plugin`), and passes a `registryFrom(…)` registry built from
  the shards to the game and every bot: `Game` and the bots reach the pool only through
  `cards/default-registry.ts`, which the plugin swaps for a stub that throws. Import the registry
  helpers from their own modules (`cards/card-registry.ts`, `cards/default-registry.ts`), never the
  `cards.ts` barrel, in anything `local.ts` reaches (`test/local-entry.test.ts`).
- **Determinism:** same seed + same controllers ⇒ identical replay. The fuzzer's `RandomSource`
  draw order and bots' default-off `timeBudgetMs` exist to protect it. The same holds across
  machines, which rooms copied onto each player's device will rest on
  (`docs/plans/replicated-rooms.md`): nothing the engine computes may read the clock, the
  machine's language or anything else of where it runs. Sort names with `primitives.ts`'s
  `compareNames` / `sortedNames`, never `localeCompare` (`test/same-on-every-machine.test.ts`);
  `MTG_REPLICA=1` on the fuzzer checks that a copy given only a game's actions stays identical.
- **`game.ts` contains a literal NUL byte**, so git and grep treat it as binary: use `grep -a`,
  and don't remove the byte (see the root `CLAUDE.md`).

## Where things are

- Core loop: `game.ts` (dispatch, priority, SBAs, combat, `moveObject`), `state.ts` (the state
  tree and selectors), `actions.ts` (`Action`/`LegalAction`), `view.ts` (`viewFor`, the redacted
  per-seat snapshot), `turn.ts`, `events.ts`, `auto-settle.ts`, `primitives.ts`.
- Rules machinery: `characteristics.ts` (layers 1–7, the cache), `replacements.ts`,
  `abilities.ts` (activated/triggered/static specs), `effects.ts` (the `EffectSpec`
  vocabulary), `filter.ts` (`CardFilter`), `target.ts`/`targeting.ts`, `mana.ts`,
  `mana-payment.ts`, `combat/`, `decisions/`, `goad.ts`, `subtypes.ts`, `this-way.ts`.
- Cards: `cards/` (`define.ts`, `helpers.ts`, `registry.ts`, one file per card in `cards/pool/`
  and `cards/tokens/`). **To add a card, drop a file in `cards/pool/` and run `npm run gen:cards
  -w engine`**, which regenerates `cards/generated.ts` and the client shards.
- Commander and decks: `identity.ts`, `deck-validation.ts`, `sample-decks.ts`, `card-replacer.ts`.
- Bots: `controller.ts` (v1 `HeuristicBotController`, `RandomController`), `bot/` (v2,
  `EvalBotController`, what live rooms seat), `target-polarity.ts`, `effect-worth.ts`. Read
  `docs/plans/bot-effect-knowledge.md` before changing how a bot picks actions.

## Tests

In `src/test/*.test.ts`, one level below the source (so relative imports need an extra `../`),
except `cards/pool.test.ts`. Each major mechanic has its own test file; read it for a runnable
example. `vitest.config.ts` turns off `isolate` (one card-barrel import per worker), which is
safe only while **no engine test mocks, spies, stubs a global or fakes timers**, and serves
the barrel as one bundled module (`scripts/vitest-card-bundle.mjs`) — a card's definition must
reach tests only through the barrel or a shard, never by importing its file directly. `table()` plays every game of a worker on one shared whole-pool registry, which refuses
`register`: a test with a card of its own builds `table({ ownRegistry: true })`. **A card's
test starts from `src/test/harness.ts`** (`table`, `spawn`/`enter`, `cast` that throws the
engine's refusal, `pick*` answers, reads); vitest doesn't type-check tests, so `npm run typecheck -w engine`
does (`typecheck:tests` alone; `npm run verify` and CI run it). **While
working, run just the files you touched, with `npm run quick -w engine -- cmdr-sokka pool.test`**
(`scripts/quick.mjs`, since 2026-12-23): the sources as they are, with no build, no vitest and no
turn to wait for, ~5 s and 0.6 GB. `-- --all` is the whole suite in ~2 minutes, `--at <commit>` runs
the same tests on an older engine (does the new one fail there?), and `-- run scripts/check-scenarios.mjs`
gives any script that imports `../dist/…` the sources instead. `npm run verify` still runs vitest.

## Commands you'll use most

(All from the repo root with `-w engine`. Full descriptions are in `docs/architecture/engine.md`.)

- `card:lookup -- "Name"`: the Oracle text, rulings and tokens, read from the offline snapshot.
  Run before authoring.
- `card:brief -- "Name"`: **read this before searching the engine by hand** — Oracle text,
  rulings, the card's triage records (needs built since flagged) and, per Oracle line, the pool's
  closest authored abilities with their files.
- `card:find -- "<phrase>" [--kind triggered] [--json "<substring of spec>"] [--limit N]`: the
  pool's abilities that read most like a phrase (ranked like `card:brief`'s analogs), each with
  card, file, text and authored shape, in well under a second. The quick way to an example.
- `card:digest`: the whole definition vocabulary on one page (`.cache/authoring-digest.md`) — every
  effect, amount, target, trigger, condition and ability field, with its fields, doc and an example.
- `card:vocab -- <term>`: what the definition vocabulary can say about a term — the pool's usage
  with small example cards, the engine declarations with their docs, the guide's lines.
- All three read the **pool index** (`engine/.cache/pool-index.jsonl` and `pool-vocab.json`,
  gitignored, `scripts/pool-index.mjs`): written by `gen:cards` from the sources, rebuilt by the
  tools when a card file (or a `src/cards/*.ts`/`src/*.ts` helper) is newer. No build needed.
- `cards:needs -- --next 60 | --rank | --by-rank | --stale [--next 150 [--names]] | --feature <key> | --audit | --greedy | --brief <family> | --recheck | --asap [--prune]`: the next untriaged cards by
  EDHREC rank, and the triage records through one need
  vocabulary (`data/needs-vocabulary.json`): what blocks the most cards, what's been built since.
  Cards flagged "Build ASAP" in the library's dev view (`data/build-asap.json`) come first in
  `--by-rank`, `--next` and `--stale --next`; `--asap` lists them with where each stands.
- `rules:uncited -- 506 508 800 | --all`: the Comprehensive Rules' rules that `src/` never cites (outside the
  pool and the tests), by section: the leads of a rules audit (`docs/plans/rules-audit-2026-11.md`). Uncited is
  a lead, not a verdict.
- `decks:stand-ins`: the sample decks' stand-ins left, deck by deck, with each one's blockers;
  `-- --implemented` deletes those whose original is now in the pool (and fixes BACKLOG's count).
- `card:scaffold -- "Name"`: writes a draft card file into `cards/scaffold/`.
- `gen:cards`: regenerates the card barrel after adding a card.
- `card:verify` / `card:text`: checks the pool against Scryfall (structure / rules text). `-- --offline`
  answers from the Oracle snapshot instead, where Scryfall is unreachable (a cloud session).
- `test`, `typecheck`, `build`. The fuzzer and scripts run `dist/`, so **build first**.
- `play:random -- --games N [--players 4] [--seed S] [--with "Card"] [--max-turns N]`: the fuzzer. A long game stops at a turn cap and passes (100 turns, 120 past 2 players; `--max-turns 0` plays it out); only a hang or a thrown error fails.
- `play:situations -- --with "Card" [--scenarios N] [--seed S]`: the situation fuzzer — a card cast
  or activated in many small random boards, seconds a card; the per-card check `verify` runs, and
  each failure prints a one-line replay. A plane or phenomenon by name too, `--planes` for all.
- `play:browsers [-- --browsers chromium,firefox,webkit,chrome,msedge] [--seeds 1-3] [--serve 4321]`:
  whole fuzzer games recorded in Node and replayed in each browser, the states' digests compared
  (`stateDigest`): that a game copied onto another device's browser is the same game. `--serve`
  leaves the page up for another machine's browser, which reports back.
- `bot:bench`, `bot:scenarios`, `bot:benchmarks`, `bot:behaviour`, `bot:crackback`, `bot:ab`, `bot:diff`,
  `bot:replay`, `bot:anatomy` (where a decision's time goes, on `data/bot-positions/`), `bot:timings`
  (decision cost in bench games at the live budget): bot measurement (the `ab-bench`, `decision-diff` and `replay-seed` skills drive them).
  `bot:ab` prints a localhost address (`http://localhost:4020/`) where its games can be watched as they play, each in
  miniature (`scripts/watch.mjs`; `--no-watch`, `--watch-port N`): give the user the address when a bench starts.
- `bot:judge -- --kind payments|discards|attacks|blocks|removal|answers|priority --decks "A,B,C,D[;E,F]" [--seeds 1-8] [--parallel 6] [--base origin/main|self] [--weights JSON] [--options JSON] [--to-end] [--deals 8 [--horizons 1,2,4]] [--about wipes|"A,B"] [--holding "A,B"] [--score-by-base] [--all]`:
  one kind of decision on named decks, the working build's answer beside an older commit's at each, and each
  disagreement played on by v2 and scored. Several deck sets and seeds are a game each, played in parallel and totalled:
  the net in evaluation points (a block that saves 23 life and one that costs 1 come to +22, not one each), the
  decider's life and its opponents', and the lines only one answer lived through. For a decision the sample decks
  hardly raise (so `bot:diff` says nothing), and for whether a change was for the better; its verdicts are v2's own
  play, so read the big gaps on their boards. `--kind removal` (2026-11-15) is what a removal is aimed at and whether
  it is fired, judged two of the decider's turns on (`--rounds`): the judge for any rule about which permanents to
  answer. A spell the new build holds is one decision, read at the first window the old build would cast it (since
  2026-12-19, here and for `--kind priority`: every later window used to count again, and one held Abrade was 25 of a
  run's 140 disagreements); two rounds on favours the cast, since what the held card is kept for comes later. `--kind answers` (2026-11-16) is every other answer a spell or ability asks for (a sacrifice, a trigger's
  target, a mode, a word as a permanent enters): thirty to sixty a game, and few differ. A `--to-end` run of 40
  games takes about three hours. `--weights` judges evaluation weights on the new side without a build of their own; `--to-end` also plays
  each line to the end of the game and counts who won. `--kind priority` (2026-11-27) is every move of the decider's own
  turn with nothing on the stack, shadowed as removal is; `--options JSON` gives the new side `EvalBotController` options
  and `--base self` makes the old side this build's defaults, so an option is judged with no second build.
  `--score-by-base` (2026-12-21) has the old build's evaluation keep the score, for a change to the evaluation itself.
  `--deals N` (2026-12-20) is for a held play, which looks worse soon and better later: each disagreement is played on
  over N reshuffled deals (`scripts/redeal.mjs`, as `bot:regret` deals) to the end of the game, the decider's win chance
  read at 1, 2 and 4 of its turns on and at the end, each a mean over the deals with its error; `--about wipes` keeps
  the cost to the disagreements where an answer casts a board wipe (or the cards named), and `--holding "A,B"` to those
  where the decider holds one of the cards (a rule that keeps a card back, whose disagreements cast neither). About
  30 s a playout, two a deal. A run of several games has a page at `http://localhost:4022/` (`--watch-port`).
- `bot:outs -- --seeds 1-6 --decks "A,B,C,D[;…]" [--parallel 6]`: every turn a seat ends dead to one opponent's
  creatures whatever it blocks with, followed to its next turn and filed (died, not attacked, that board cut down,
  attacked and lived), with what it cast that turn and the wipes it and the others held. Says how often each out comes,
  and finds the turns worth rebuilding.
- `bot:losses -- --seeds 1-4 --decks "A,B,C,D[;…]" [--parallel 6] [--game-minutes 15] [--budget work|live|count|MS] [--all]`: the screen for losses
  worth reading. For each seat eliminated: the attack that killed it against the block arithmetic (combat dealt more
  than the arithmetic allowed as it blocked; alive had the creatures its own costs tapped stayed untapped; alive had its
  attackers stayed home, with the killer's board already there to see when it attacked), an answer it was offered a
  cast of and held, a wipe it could have cast on its own turn, and life it spent against what it died by. A flag is a
  reason to read, not a verdict (about one loss in ten is flagged); each flagged loss prints the `bot:watch` line for
  its turns, and a game past its minutes is stopped and named. It plays on the work clock (`--budget work`, below), so
  wild boards finish and a seed still replays (The First Sliver's 24 games: 18-44 minutes each and five unfinished on
  counts).
- `bot:kills -- games/*/*.json.gz [--rate 0.3] [--parallel 8] [--list 30] [--save DIR]` (2026-12-22): how many kills the bots
  miss. From a kept turn's first main phase every line of up to three plays is tried until someone dies, then played for real,
  and v2 plays the turn from the start; each miss prints its `game:replay` line. Read the ones that win the game first: with
  several opponents left v2 may have preferred its own turn. 564 games at 0.6 in a quarter of an hour.
- `bot:flags -- games/<day>/*.json.gz` or `-- --decks "A,B,C,D[;…]" --seeds 1-4 [--parallel 4] [--budget work|live|count|MS]` (2026-11-26):
  the bots' casts and activations that did them no good, in kept games replayed or fresh v2 games. A spell that fizzled
  in the game (a discovered Deflecting Swat aimed at the discover itself), and one that, played out until the stack
  settles against not doing it (passing, or declining a "you may cast"), changed nothing but the card and the mana;
  `--worse N` also those scoring N below not doing it (noisy: the score sees no further than the stack). Each flag
  prints the `game:replay` or `bot:watch` line for its turn; `--self-test` rebuilds the Swat board and must flag it.
- `deck:read -- "World Shaper" [--cards] [--all] [--json] | --bench | --list | --file deck.txt` (2026-12-14): a deck's payoffs and
  enablers, theme by theme (`src/deck-reading.ts`): the event and what it happens to, the cards that want it, the cards
  that do it and how often, and how much of the deck is either. A report to judge by eye; the turn plan reads pairs of cards through it behind `EvalBotOptions.payoffReading`, off by default (`bot/payoff-reading.ts`).
- `deck:pairs -- "World Shaper" [--card Name] [--max 40] [--seeds 1] [--turns 3] [--lands 10] [--board "A,B"|none] [--parallel 4] [--fast] [--budget MS] [--log] | --pair "A|B" [--deck D]`
  (2026-12-14): the pairs the deck reading nominates, measured: v2 plays each pair, and each card alone, with the deck as
  its library, and the synergy is the evaluation of both less each alone. The cards come a turn apart, in both orders, and
  the board is scored as each turn ends: the report gives the better order and the curve over the turns. Forty pairs in
  about two minutes on four cores (`--fast`, v1's attacks: a quarter less, eight of the top ten the same).
- `deck:lens -- --from 201 --pods 4 [--max-turns 40] [--parallel 3] [--game-minutes 30] [--log [--all]] | --decks "random:7,…" [--seed 1]` (2026-12-14): how
  often a v2 seat's cast turns on a payoff and its enabler, in random-deck games: where the payoff was at each enabler cast,
  the order where both were castable, payoffs held three turns for their own enablers. A count to read, not a verdict.
- `decks:average -- [--from 20] [--count 40] | --pods 6` (2026-12-14): EDHREC's average deck for commanders the bots have no
  knowledge of, as deck files for the `--decks` tools (`.scratch/edhrec-average/`, gitignored; needs json.edhrec.com allowed
  and `NODE_USE_ENV_PROXY=1` in a cloud session). The nearest thing to players' own decks for a survey.
- `bot:engines -- --pool blitz|strong-only|strong --games 96 [--parallel 6]` / `-- --report FILE`: which permanents come
  before a turn that brings far more than its board showed, and what the bots' removal takes. Logs each turn's board as
  it began beside what the turn brought, and each removal aimed with what else was there; the report sorts the cards by
  EDHREC rank, the bots' `engineScore` and what the definition says the card does, and says which sorting
  tells apart the cards worth answering (2026-11-15: the commander, then token makers).
- `bot:removals -- --pools starter,upgraded,strong,casual --games 25 [--parallel 6] [--options JSON]` / `-- --report [FILE] [--examples 12]` (2026-12-19): what the bots
  spend removal on, over whole v2 games on the work clock. Every removal aimed at an opponent's permanent, with the caster's own turn, the
  target's worth (`targetValue`), what else was there, what the caster held, and the best thing an opponent put down in the two rounds
  after with whether there was removal left for it. The before-and-after of a change to when removal is fired
  (`docs/plans/removal-policy-review.md`); `bot:judge --kind removal` says whether a changed decision was better.
  `--options` gives every seat `EvalBotOptions`: a setting's census, to set beside the defaults' on the same seeds.
- `bot:watch -- --decks "The Ur-Dragon,Lathril,Ureni,Giada" [--seed 1] [--budget 1000|work] [--count] [--turns 31-34] [--options JSON]`: one
  whole game of v2 seats at the live clock, written out to read: each turn's board and hands, and every decision with
  how it was reached. For looking over the bots' play by eye; deck names match the strong decks first, then the starter
  decks, then the **tooling precons** (`scripts/tool-decks.mjs`, for all four `--decks` tools: 68 more Wizards precons
  the pool plays as printed, `data/tooling-precons.json`, read by scripts alone so no player is ever offered one;
  `node scripts/gen-tooling-precons.mjs` rewrites the file as the pool grows), or a deck file ending `.json`
  (`{ name, cards, commanders }`, a seat's deck as a kept game's record holds it). `--count` plays count budgets (the game
  `bot:outs` and `bot:judge` play for that seed), `--budget work` the one `bot:losses`, `bot:flags` and `bot:hunt` play, and
  `--turns` prints those turns alone.
- `decks:random [-- --seeds 1-12 | --show 7 [--commander Name] | --report | --check | --pods 3 | --write DIR] [--spice 0..1]` (2026-12-09):
  random Commander decks with a plan (`scripts/themed-decks.mjs`): a random commander, the themes its text names, a real
  deck's skeleton and cards that share the themes, from the whole pool. Every `--decks` tool seats one as **`random:7`**
  (or `random:7:Lathril`), and `bot:decks --pool random` deals tables of them: for watching the bots on cards the kept
  decks never show them (`bot:losses --decks "$(npm run -s decks:random -w engine -- --pods 6)"`).
  `RANDOM_DECK_SPICE` (default 0.5; 0.3 is about a precon's card quality) moves a whole bench. Tool-only.
- `bot:hunt [-- --minutes 30] [--findings 1] [--from N] [--budget work|live|count]` (2026-12-09; the `random-hunt` skill): pod after pod of
  four fresh random decks, each through three screens on the work clock (a seat sitting on castable cards or its commander,
  `bot:losses`, `bot:flags`; a throw or a hang), until one flags something or the time is up. Findings, each with the
  `bot:watch` line for its turns, go to `.scratch/random-hunt/<run>/findings.md`; the next hunt carries on from its seed.
- `bot:probe [-- <file or board name>] [--log] [--scores] [--list] [--strict] [--options JSON]` (2026-12-11; the `bot-probe` skill): concept probes, small
  built boards that each ask one thing a decent player knows (a fast land goes down while it enters untapped, the cost
  reducer is cast first, a kill is taken), played by v2 for a turn or a few and checked against the expected play, in both
  hand orders (a board passing one way only is order-dependent: a tie left to listing order). `--scores` prints what each
  decision compared, and a board marked `known` is a recorded lead (BACKLOG "Bots"), listed but not a failure. Boards are
  `scripts/probes/<concept>.mjs`; a failure is a lead with its board already built. Seconds a file; not in `verify`.
- `bot:second -- --decks "A,B,C,D" [--seed 1] [--max-turns 40] [--think deep|more|next] [--all]` (2026-12-11): a second
  opinion on one count-budget game, for picking the turns worth reading where no screen flagged anything. At every
  decision a second v2 for that seat, with far more thinking, is asked the same question; the disagreements are listed by
  kind, a pass where the second plays something first (a seat sitting on a castable creature one turn short of the idle
  screen), and "one play over another" only counted. Same evaluation, so what both value wrongly isn't flagged, and the
  second is sometimes the wrong one: a place to read, not a verdict. About four times a plain game's time.
- `bot:speed -- --decks "A,B,C,D[;…]" --seeds 1-4 [--budget work:1000] [--out a.json] [--against b.json]` (2026-12-15): how long
  whole bot games take and which decisions the time goes to; `--against` says whether each game was the same move for move,
  the check that a speedup changed no choice. Six at a time at most, and nothing else heavy running.
- `bot:versus -- --decks "A,B,C,D[;…]" --seeds 1-4 --new '{"…":true}' [--new-budget work:1000]` (2026-12-15): whether a bot
  setting costs games: one seat plays it against three without, every deck taking the seat once a seed; even is 25%. It prints a
  localhost address (`http://localhost:4021/`) where the run can be watched as it goes: give the user the address when one starts.
- `bot:field [-- --rounds 4] [--rotate --old DIST | --new-options JSON] [--dir DIR] [--only A,B] [--parallel 14]` (2026-12-16):
  tables of decks nobody tuned the bots for, the EDHREC average ones by default: win share by deck, why seats lost, what went
  unused; `--rotate` is an A/B with every seat of a table tested in turn. **Read it by full table, never by game**: the same deck
  wins all four games of most tables, and a run called at twenty tables has been six points out; 50 tell four points apart.
- `bot:tags [-- --check sweeper] [--all] [--extras] [--json FILE]` (2026-12-20): the bots' card readers (`sweepsOf`, `isAnswer`,
  `isRemoval`, `answersAPermanent`, `manaPerTurn`, `tokenRate`, `drawRate`) against Scryfall's oracle tags: the pool's cards tagged
  as a kind that the reader doesn't recognise, best-ranked first. Leads, not faults: some tags are wrong for this.
- `bot:census [-- --top 8000] [--mode abilities] [--report FILE] [--cards "A|B" --log] [--board rich]` (2026-12-16): every card in a bot's hand,
  or every activated ability, on four boards (the last, `rich`, with something for nearly every card to work on): what it
  never uses, whatever deck it is in. Not used there is a lead: give it a board of its own (`bot:probe`) before calling it refused.
- `bot:combos [-- --only "Niv-Mizzet" --log] [--rest]` (2026-12-16): every Spellbook combo in a folder of decks set up at a table
  of four, and which of them the bot wins with. `bot:price`: what a card, a land, life or a turn is worth in win chance.
- `bot:strength -- --ranks 1172-5000|--pool FILE|--ends DIR [--best 100 --worst 50]|--decks DIR --games 18000 --dir NAME [--player light|work:25] [--players 2] [--spells 300-1100] [--fleeting]` / `-- --report --dir NAME [--top 40] [--card "A|B"]`
  (2026-12-29, `docs/plans/card-strength.md`): how much each card of a pool adds to its player's chance of winning, by the shuffle alone:
  random decks, quick bots, the seats dealt it early against the rest, and the same card gone as soon as it has arrived. A card below the
  Blank Page is one the bots hurt themselves with, and so is one whose casters win less than those who held it (the report's last list): a
  lead for `bot:probe`. ±2.4 points on 460 cards in 21,000 games, about two hours on this PC; a run carries on where its folder left off.
- `bot:commanders -- [--top 100] [--minutes 60] --dir NAME [--player light|work:300] [--only "A|B"]` / `-- --report --dir NAME [--json FILE]`
  (2026-12-30, `docs/plans/card-strength.md` "The commanders"): how strong the most played commanders are in their own average decks
  (`decks:average -- --count 100 --all` fetches them once), and how much is the commander: whole four-player games, each seat's
  commander real or a blank nobody can cast. One that adds nothing is a lead for `bot:probe`: the bots can't work it.
  `--report --how` says what each deck wins and loses by.
- `bot:regret -- --decks "A,B,C,D[;…]" [--seeds 1-2] [--each 20] [--deals 8] [--confirm 24] [--kinds move,attack] [--against JSON] [--dist DIR] [--only FILE]` (2026-12-17):
  decisions sampled from whole games, the bot's answer and the next-best ones each played on over the same reshuffled deals,
  and those another answer beats, by how much win chance. No rule about what a misplay looks like, so it finds kinds no screen
  knows; slow (240 decisions took four hours on this PC). It keeps each position (`.scratch/regret`) to ask again on another build.
  `--against '{"dangerHold":true}'` keeps only the attacks a bot with those options makes otherwise, and totals them: an option
  judged by win chance over many deals. Confirm what one run suggests on fresh seeds: the first split found here didn't hold.
- `bot:shortfall [-- --minutes 5] [--parallel 6] [--each 8] [--options] [--read]` (2026-12-30): where the quick bot (v1, every
  player in v2's look-aheads) falls short of the search: whole games of quick bots with real decks, a sample of their moves
  scored by v2, and the loss summed by what was done and what was better, with the games to look at. `--options` keeps every
  spell it could have cast at a choice between several, with its score: what `bot/cast-order.ts` is fitted to and judged by.
- `bot:own-scores [-- --minutes 20] [--parallel 6] [--decks "A,B,C,D[;…]"] [--save DIR] [--read]` (2026-12-30): where the full bot does other
  than its own scores say, over whole games with real decks: a win on the spot passed over, a way out of losing not taken, a
  move under passing with no plan behind it, a play it waited with that never came, and a lesser one made in its place.
  Nearly all it does against its scores is meant; these five lists are the rest. `--save` keeps the position before each move
  listed. It prints a localhost address (`http://localhost:4023/`): give it to the user when a run starts.
- **`--budget work`** (2026-12-15, `scripts/bot-clock.mjs`): a clock that counts the engine's work instead of time
  (`work-meter.ts`), 1 s a decision, 8 s a seat's own turn, 2.5 s another's, so a whole game ends in a minute or two and
  still replays however busy the machine. The default of `bot:losses`, `bot:flags`, `bot:hunt` and `deck:lens` (`--budget count`
  is the search's own counts, as `bot:judge`, `bot:outs` and `bot:bench` play); `bot:watch`, `bot:replay`, `bot:decks`,
  `bot:ab`, `bot:speed`, `bot:versus` and `bot:scenarios` take it.
- **Every whole game these tools play is kept** (`scripts/keep-game.mjs`, 2026-12-28): the live site's own record, which
  `game:replay` plays, with a row a turn (each seat's score and what it has in play), in `.scratch/bot-games/<day>/`. A new
  tool that plays whole games creates them with `keepGame`; `KEEP_GAMES=0` keeps none.
- `bot:captures`: the positions captured from live games (`captures/`), open and resolved, with
  v2's answer today; `-- resolve <name> --note "…"` moves a fixed one to `captures/resolved/`,
  where it gates.
