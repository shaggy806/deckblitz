# Client / UI gaps

The detail behind `BACKLOG.md`'s "Client / UI" items: what the client can't show or ask yet,
and the cleanups found along the way. `BACKLOG.md` keeps one line per item under the same bold
title; when one lands, delete it here and move its `BACKLOG.md` line to `COMPLETED.md`. The animation follow-ups are in
`docs/plans/legibility-of-play.md`, "Follow-ups".

- **A permanent's own menu and the payment preview on touch** (found 2026-11-30, building them). The menu opens on a right-click (`MiniTile.onContextMenu`, not given on touch) and the preview on a hovered hand card or menu item (`hoverPay`, off on touch). On touch the menu could open on a long press (the tile's popover already swallows the browser's long-press menu, `useHoverPopover`), and the preview could show for the hand card a first tap picks (`handPick`).
- **What one player alone knows of a hand or library isn't kept** (found 2026-11-25, building the hand cards every player knows, `VisibleObject.knownToAll`). Knowledge is tracked only when it's everyone's: `GameState.publicStints`, an open stint read by `view.ts`'s `knownToAll`. Two cases fall outside it. (1) A private look: Gitaxian Probe's or Peek's "look at target player's hand", or a hideaway look, shows the cards for the look and is then forgotten, though the player who looked still knows them; it would take a per-player record ("known to these players"), kept while the card stays in that zone, closed the way a stint is. (2) A known card that goes back into a library and is drawn from a known position (put on top by Brainstorm-style effects after being bounced, or a known top card drawn): `Game.trackPublicity` closes every hidden-to-hidden move but one (a card revealed by the resolution that puts it into a hand), because a search or a card put back from a hand isn't traceable; a draw of a known top card is, and could keep its stint.
- **B335's display gaps** (found 2026-11-18 by the overnight lane agents; the "hexproof from" chip and Callous
  Oppressor's chooser fixed 2026-11-29, `COMPLETED.md`). A keyed token is
  logged as "Vecna Token" while its tile says "Vecna" (how keyed tokens already behave). A decision popup can sit
  for a moment under the timed "Alice reveals" overlay (existing behaviour, seen with Manifold Insights). A card
  revealed on its way into a library (Wheel of Sun and Moon's `arrangesLibrary` order) shows as "a card" in the
  History, and Ertai's Meddling putting a card back onto the stack has no log line (it would want an event and a
  `format.ts` case).
- **B334's prompt and log wording** (found 2026-11-17 by the overnight lane agents). A `choose-modes` asked to
  pick an opponent or a life total logs as "Alice chose mode(s) 2" in the History (Verdant Mastery, Baleful
  Mastery, every `offerToAnOpponent`, Reverse the Sands): the log should name the choice. Harvest Pyre's X
  prompt says "choose X" where it means how many cards to exile (Gorex's was fixed 2026-11-29 with an
  `xCost.exilesFromGraveyard` flag; Harvest Pyre exiles another way). The graveyard blitz offer (Sabin, Tenacious Underdog) shows a generic "Cast
  (blitz)" without its discard or life part. The graveyard-card vote's popup (Custodi Squire) has no source
  name in its title. Boneyard Parley's pile fate reads "goes onto the battlefield" without "under your control".
  The Foretell button shows no cost now that Ranar and Cosmos Charger change it.

- **A touch view for phones and tablets** (the user, 2026-11-23: a friend plays on a phone and
  finds the hand hard to open; surveyed that day, and step 1 of the order below built). **Where
  it is headed** (the user, the same day, of the friend's screenshot): a phone shows the board
  as that screenshot does — the whole desktop board, every seat at once, drawn small — and
  never scrolls; what a finger has to hit or read is drawn large over it. So not a phone layout
  of its own. The rule: a touch device gets
  its own view and a mouse-and-keyboard player sees no change, so every change is gated on the
  device (`(hover: none) and (pointer: coarse)`, read once into a `data-touch` attribute on the
  root as `data-reduce-motion` is), never on window width alone. Surveyed in Playwright's
  Chromium with touch emulated (iPhone SE, 13 and 14 Pro Max, Pixel 7, iPad Mini and Pro 11, each
  upright and on its side), the landing page, library, deck builder and a 2- and a 4-player dev
  room; not on a real phone, and not in Safari. What it found, worst first:
  - *A tap is a hover and a click at once.* The lowered tray shows 22-32px of each hand card. A
    tap there raises the tray and, in the same tap, plays the card under the finger (a Plains was
    played by the tap meant to open the hand, iPhone 13 on its side and iPad Mini). With a phone
    upright the fan is as wide as the screen, so every lowered card is under the Pass bar: the
    tap meant for the hand pressed Pass and moved the game to declare attackers.
  - *The raised tray doesn't drop.* Nothing sends `mouseleave` until the next tap lands
    elsewhere, and that tap acts on whatever it hits. Raised on a phone on its side, the hand
    covers the player's whole battlefield.
  - *A permanent a decision is picking from can't be read without picking it.* A tap on a tile
    opens its card and clicks it. With nothing asked that is harmless (checked 2026-11-23: a
    tap on your own land opens its card and the menu of its abilities, and taps nothing for
    mana — the survey first said it did, wrongly), but while attackers, blockers or targets
    are being picked the tap that reads a creature picks it. And the card it opens is small:
    61 of the screen's pixels wide on the friend's phone, its rules text 6, the ability
    menu's button 13 tall.
  - *The top bar runs off a phone held upright.* At 390px wide History is cut, and Capture and
    the Game menu (leave, concede) are off the screen with no way to scroll to them; the phase
    track is gone too, so stops can't be set.
  - *A phone on its side has no room for the board.* At 750x342 each player's panel is ~110px
    tall and its head takes 60px of that: one row of 40px tiles shows, the rest scrolls inside
    the panel (fifteen of an opponent's creatures were below the fold in `SWARM`). Four players
    there, or upright, show one or two tiles a seat.
  - *Small targets and text.* About half the controls on the board are under 32px on a side
    (zone buttons 18px tall, phase steps 28x19, the top bar's buttons 19px tall); text on tiles
    is 7.3px on every phone.
  - *How the friend's phone showed it* (his screenshot, 2026-11-23: Chrome on a Samsung phone,
    upright). Not the 390-412px layout above: the page laid out ~980px wide and shrunk to the
    screen, which is Chrome's "Desktop site" setting (it ignores the page's viewport tag).
    Reproduced at 980x1668 with touch, the same picture: the whole desktop board and top bar,
    at 0.42 of their size. On the phone that makes Pass 45x13, Settings 27x9, a zone button 32x8,
    the lowered hand 12 tall and tile text 3. The device still reports `(hover: none)` and
    `(pointer: coarse)` there, though its user agent says desktop, so the flag above holds and
    a user-agent test would not. A touch device whose window is far wider than its screen
    (`innerWidth` against `screen.width`) is in this mode, and the page can't turn it off: a
    line telling the player to untick "Desktop site" is what it can do, once the upright phone
    view is worth switching to (today it loses the Game menu).
  - *What already works.* No page scrolls sideways at any size. Tablets get the desktop layout
    whole (iPad Mini on its side is 1024x768, close to the 1366x768 the suite runs at): there
    only the taps are wrong. The landing page, library and deck builder reflow to one column
    and are usable; the landing's "New here?" card covers the room-code field at 390px.
  **Built (step 1, 2026-11-23):** `ui/touch.ts` (the flag, and `--touch-k`: how many CSS
  pixels the page spends on one of the screen's, 2.38 for the friend's 980px page on a 412px
  screen); the lowered tray takes no taps and a **Hand** button, bottom left, raises and lowers
  it; a tap on a raised card picks it (grown, as a hovered one) and a second plays it, the tray
  going down after; the Hand button, the Pass bar, the decision banner and the hand's cards
  are sized by `--touch-k`, so they are a finger's size in either mode (44 of the screen's
  pixels tall; the hand's cards 96 wide, 158 picked); the page is `100dvh` tall by touch, so
  the address bar no longer makes it scroll. `e2e/touch-hand.spec.ts`. Desktop compared before
  and after at 1366x768, 1920x1080 and 2560x1440, tray lowered and hovered, 2 and 4 players:
  the same pixels, to the handful that differ between two runs of one build. **Not checked on a
  real phone or in Safari**: whether `screen.width` is the screen's own width in Chrome's
  Desktop site mode (if it reports the page's, `--touch-k` is 1 and the buttons are as small
  as before, no worse), and whether `100dvh` ends the scroll there.
  **Built (step 2, 2026-11-23): reading a card on the board.** `useHoverPopover` by touch: a
  tap on a permanent, a commander or a revealed library top opens its card after whatever the
  tap did, except on a permanent a decision is picking from, where the tap only answers; a
  **long press** (0.45 s) opens the card and clicks nothing, anywhere; the next touch off the
  tile closes it, a tap on the card itself included (it takes the pointer by touch, so the tap
  doesn't reach what it covers); the open card is kept across the board's per-frame remount.
  The card is 150 of the screen's pixels wide (text 15), the ability menu's buttons 44 tall,
  and the card keeps off the bottom row of buttons. `e2e/touch-read.spec.ts`. Desktop compared
  again, the same. Long presses were sent through Chromium's touch events; **what a real
  phone's browser does with one (its own menu, a click as the finger lifts) is unchecked.**
  **Left, in order:** (3) the rest of what a finger reads or answers, sized by `--touch-k`:
  the stack's entries (their own hover code), the History's card names (the same hook, their
  card not yet sized), the mulligan, zone viewers, the menu of ways to play, the X and number
  boxes, the top bar's buttons and menus; (4) a phone whose page is as wide
  as its screen laid out 980px wide too (the viewport tag set by script, on the game page
  only), so both modes are the one the user asked for, and the upright layout that loses the
  Game menu is gone; (5) what the tray should do after a card with a menu of ways to play is
  cast (it stays up now). Not measured: a room on a phone's own worker (local
  and replicated rooms load the engine and ~32,000 card definitions there), the mulligan,
  targeting arrows, zone viewers and decisions at phone sizes.

- **What the scenario builder can't say yet** (`docs/plans/scenario-builder.md`). A
  `ScenarioSpec` has no controller apart from the owner (a stolen permanent), no transformed or
  face-down card, no effects lasting a turn, and nothing on the stack — so "Edit from here"
  leaves all of those behind (and drops damage a creature can no longer hold without them). The
  turn number, a commander's cast count and damage marked are fields since 2026-10-13. A commander placed in a library goes to its
  bottom, whatever its place in the list. Each is a field on `ScenarioCard`/`ScenarioSpec` and a
  step in `server/src/builder.ts`'s `buildScenario` and `snapshotScenario`.
- **The Pass bar sits over the rightmost hand cards** (found 2026-11-11). At 1366x768 the fixed
  `.priority-actions` bar (Pass, Pass Turn, Auto-pass) covers the lower edges of the fan's last cards, and in the
  lowered tray their whole peek: the pointer moving onto that part of a card is over the bar, outside
  `.hand-strip`, so the raised tray drops (traced 2026-11-11 while fixing the hover bob). Options: keep the fan
  clear of the bar (narrower on short screens, or shifted left), or lift the bar above the raised tray's cards.
  **Tried 2026-11-30 and taken out before deploying** (commits e3b068e84 and 44dbf8d65): narrowing the fan and
  shifting it left of the bar. Measuring the bar's width moved the hand mid-play, as the bar appears only with
  priority (`hover-carry.spec.ts` failed); a fixed reserve (`370px * --ui`) ran the tray's left end off the
  screen, and capping the tray to stay on it overlapped an 11-card hand's cards so their centres were covered
  (`exile-from-library.spec.ts` failed). So the narrowing costs card readability on short screens; the other
  option (the bar above the raised fan, or the tray not dropping while the pointer is on the bar) is untried.
- **Quality-of-life room options (house rules).** Options the room creator can turn on before a
  game that are technically against the rules but make play smoother. The user's example: mana
  that, when tapped, doesn't have its colour decided until it's spent on a specific coloured
  cost. Each would be an opt-in room setting, off by default, since the engine otherwise follows
  the Comprehensive Rules exactly: a field in the lobby's `RoomSettingsPanel` and a key on
  `protocol`'s `RoomSettings`, checked in `PendingRoom.setSettings` and applied in
  `toGameConfig`, as starting life and the first player are.
- **Server-side deck save and share** is still unscoped. Decks live in `localStorage`.
- **The game page's own rendering on a slow laptop** (2026-10-13/14). **Mostly fixed; one
  cost left, no Lite setting needed yet.** The user's i5-6300U laptop (2 cores / 4 threads,
  16 GB, Chrome 153, 1366x768) ran a local blitz on 2026-10-13 at ~42 fps with ~120 main-thread
  freezes a minute, the worst 762 ms (`docs/plans/local-rooms.md`, step 6). Fixed since: the
  board-fit search starts from the last width (`game/boardFit.ts`) and is skipped when a
  board's room and rows are unchanged, each seat's board ref is stable, and the stack glow and
  decision banner's pulse animate a pseudo-element's opacity on the compositor (d7f00bbf).

  **Measured on the laptop, 2026-10-14** (live site at e947bf60, driven through Claude in Chrome
  with an in-page probe: long tasks, long-animation-frame entries, rAF frame gaps; the
  "Tramplesaurus Rex" Ghalta precon with a bot playing the seat, so a real game; each run cut at
  game over):

  | run | bots think | opponents | minutes | fps | long tasks/min | worst | frame gaps >250 ms |
  |---|---|---|---|---|---|---|---|
  | 1 | in the page | Sidisi, Kykar, Zurgo (53 permanents) | ~6.5 | ~55 | ~15-20 | 340 ms | 10 |
  | 2 | on Lightsail | Muldrotha, Elsha, Karador (45) | 8.7 (not over) | 56.7 | 3.9 | 126 ms | 0 |
  | 3 | in the page | Yasova, Alesha, … (35) | 6.7 | 57.2 | 1.9 | 103 ms | 1 (at load) |

  (Run 1's probe kept counting a minute or two past game over, so its per-minute figure is a
  range.) **Not CPU contention**: run 3 had the bots in the page and was the quietest; the
  cost follows the board — what's on it and how much happens — not where the bots think. So the
  worker needs no yield or smaller budget. Bot decisions in the page: p90 84-88 ms, p99 302-498
  ms, the worst 417 ms and 1.56 s (the 300 ms budget overshoots between simulations, as on
  2026-10-13).

  **What's left** is run 1's ten 250-400 ms frames, all one thing: a frame's board landing.
  The long-animation-frame entries put them in `usePlayback`'s `show` (the timer that puts the
  next view on screen: the source position resolved against the live bundle), 290-340 ms of
  script of which 190-260 ms is forced style and layout, and React's scheduler right after with
  another 75-205 ms forced. That's the board mounting afresh (`Table` remounts per frame shown)
  and layout effects measuring it mid-render, on a 50-permanent board. The next step, when it's
  worth one: keep `Table` mounted across frames, then see which layout effect forces the
  layout (a dev-PC trace with the page throttled 4x is enough now that contention is ruled out).
  The smaller items: the active-seat `background-color` transition on `.app` (~2%), the tiles'
  hover `box-shadow` transitions, card flights the compositor refused (`ghost-flight`, reason
  4096). A Lite setting (Auto/Full/Lite, switched by measured freezes, not hardware hints) only if
  a busier board shows freezes again. To trace: the CDP `Tracing` domain with the
  devtools.timeline categories (plus `disabled-by-default-devtools.timeline.stack` for
  forced-layout call stacks) on a `vite preview` build, mapped through a `vite build
  --sourcemap` copy (trace call frames are 1-based). The laptop's own Chrome can be driven
  through Claude in Chrome (it's "Browser 2" there) with an in-page probe, no build needed.

**The scenario builder can't hold the initiative or a dungeon position**

The scenario builder's
`ScenarioSpec` (`protocol/src/scenario.ts`) has no field for the initiative or a dungeon
position. "Edit from here" drops both, so a manual check has to reach them in play: cast an
initiative card.

**A deck can't name its sticker sheets.** Found 2026-11-16 (B333, `docs/plans/stickers.md`): rule
123.2a has a deck that plays stickers bring its own sheets (at least ten). `DeckList.stickerSheets`
takes them, but the deck builder and the import set none, so a deck with a sticker card brings all
48 Unfinity sheets and three are dealt at random from those.

**What the prompt reviews found, still open.** Found 2026-11-30 (the user: "set up a way for you to
mass analyze prompts given by the game to see if they make sense from a user perspective", then
"keep checking other games"). `npm run prompts` over every kept game from 2026-11-22 to 11-30 (393
games, about 27,000 decisions): 1,350 different screens, read by ten agents and checked. The same
day's fixes (in `COMPLETED.md`) gave a yes-or-no "may" or "unless" the asking ability's words,
named copies and gone tokens as their tiles do, reworded target banners and seats, tutors, the
"Put none" buttons and the riot / card type / read ahead lists. What's left, the biggest first;
**checked** means confirmed on the screen or in the code, the rest is a reader's judgement on the
screen's exact words.

1. **Discover's and cascade-like "Don't cast" never says where the card goes** (your hand:
   Pantlaza, Chimil, Trumpeting Carnosaur, Breaching Dragonstorm; the bottom: Descendants' Path),
   and a paid "Cast Chaos Warp?" shows no cost, nor that Emet-Selch's cast is from the graveyard.
   The `cast-now` banner; the offer would need what declining does.
2. **An X the engine knows is left as X.** Checked: Tymna's "Pay X life (X = opponents dealt
   combat damage this turn)" is fixed text in `cards/pool/tymna-the-weaver.ts`. Also Pantlaza's
   "Discover X, where X is that creature's toughness?", Palantír's "mill X cards", Rocco's "mana
   value X or less", Ghalta and Mavren, Thieving Skydiver, Niv-Mizzet's "Pay that much life", and
   tokens named "X/X Dinosaur Token (Trample)" in the damage banner. Wants the prompt worked out
   as it's asked.
3. **A granted ability never names the card granting it.** Checked: The Tabernacle at Pendrell
   Vale on every creature, Noble Heritage on Queen Marchesa, Cultist of the Absolute on Tana, the
   Bloodsower (her sacrifice, and an opponent's "Pay ward—Pay 3 life"), riot, myriad on Changeling
   Titan. The ability's own words now show on a yes-or-no; the granter's name would need the
   engine to say where a granted ability came from.
4. **Target banners drop the card's restriction**: Restoration Angel's non-Angel, Legion
   Warboss's "attacking creature with lesser power", Skyclave Apparition's "nonland, nontoken …
   mana value 4 or less", Wrathful Raptors' "isn't a Dinosaur", Sword of Hearth and Home's "you
   own", Opportunistic Dragon's "an opponent controls", Shield Broker's "noncommander". The board
   lights only legal ones, so a player can't tell why the rest are dark; `describeTargetSpec`
   words a slot's kind and controller, not its `CardFilter`. Lists join with "or … or …".
5. **Several targets, nothing saying what each is for**: Shadrix Silverquill and Balor (each mode
   a different player), Coveted Falcon, Necron Deathmark; "(1 more from it after this)". Inferno
   Titan's "choose up to 3 targets" has Done off at 0 (the card says one, two or three).
6. **What a search is for, or allows, goes unsaid**: Intuition and Gifts Ungiven ("Choose 2 to put
   into their graveyard", never naming whose), Genesis Ultimatum and Forbidden Alchemy (where the
   rest go), Sunforger's bare "Choose a card", Force of Will's and Force of Negation's "Choose a
   card to exile" (a blue card, the alternative cost), Champions of the Perfect (an Elf), Breach the
   Multiverse ("from Bob's cards"), "put onto the battlefield" without "tapped", an opening hand's
   "choose a card to exile" that never names Gemstone Caverns, and choices with nothing to choose
   (Scroll Rack's and Twilight Prophet's "choose 2" of 2 and "choose 1" of 1).
7. **Choices of a player or a step titled "choose one"**: Baleful Mastery's "Choose Carol | Choose
   Dave" (which opponent draws), Wall of Shards, Transforming Flourish, Lethal Scheme,
   Fatespinner's "Draw step | Main phase | Combat phase" (which to skip), Captivating Glance's
   clash "it", and "choose one" with a single option (Venser, Teval's Judgment); Seize the
   Spotlight's "Choose fame | Choose fortune" with neither explained.
8. Dangling pieces: Myriad's "attacking this player? — Carol", Sylvan Library's "— Rootbound
   Crag", "Pay ward—Pay 3 life", "card(s)", "Number of 7" on a number picker, Galvanic
   Discharge's bare "E"; Inniaz's "for the player to its controller's left".
9. Words from the wrong side, or a "that" never named: Palantír's and Combustible Gearhulk's
   "Have them draw … / you lose" asked of the opponent, Liar's Pendulum (the named card never
   shown), "that Dragon", "that card", "that player" (Sarkhan, Tainted Pact, Suture Priest, Wan
   Shi Tong).
10. Combat: "choose what each attacks — 0 of 1" for tokens entering attacking (Adeline, Anim
    Pakal); an attack tax nowhere on the declare-attackers banner; "All attack" against "Select
    all"; "lethal 5 lethal"; "You divide … damage" never saying why; proliferate's "All mine" lit
    with nothing of yours, and no counters shown.
11. Slaughter the Strong lights Betor (power 5) under a total-power limit of 4 (checked in the
    offer).

*Looked into and not findings*: a "may" sacrifice or discard with no decline button (Braids,
Springbloom Druid, Formidable Speaker; each was asked as a Yes/No first); Tana and Queen Marchesa
"naming the wrong card" (granted abilities, item 3); Copy Enchantment's "click what it enchants"
(it entered as a copy of an Aura); a mulligan of "8 cards" (one was Nykthos, Shrine to Nyx); a
"?" card and copies named by what they copy (the review's reader, fixed).

**The cohesion audit's changes.** Found 2026-11-21 (the user: "examine all the elements on each page
and in each stage of the game … list any changes that you think should be made to make the website
more cohesive"). A walk of the landing page, About, the card library, the deck builder, the lobby
and a game from the mulligan to the result, at 1920x1080 with a 1366x768 spot check, in Playwright
Chromium: a screenshot of each state, and every kind of control hovered and focused once with its
computed style read before and after. Each item is a place where one page or stage breaks a pattern
the rest of the site follows. The numbers are the audit's own and stay as items land, so "item 7"
means the same thing in every session. Not looked at: the scenario builder, the Capture panel and
the test-rooms menu (dev only), the tutorials past their first step, spectating, 2560x1440, and
most of the rarer decision prompts.

Site-wide:

1-3. Landed 2026-11-21 (`COMPLETED.md`): the focus ring, gold checkboxes, and `button.primary` on
   the confirming buttons. Two things left from item 3. **Pass (space) is still plain**, on
   purpose: it is the do-nothing answer, and lit for the whole game it would be the loudest thing
   on the board — the user's call. **The same gold comes from six classes**: `button.primary`,
   `.result-primary`, `.seat-panel-ready-btn.next`, `.coach-next`, `.bp-primary`, `.rr-primary`
   (and `.landing-cta`); fold them into `primary` when one is next touched. The decision banner's
   prompts were given `primary` by reading `App.tsx`'s buttons, and only the attack and damage
   ones were seen live: a prompt whose confirming button is still grey is a miss, not a choice.
4-12. Landed 2026-11-21 (`COMPLETED.md`): the primary button last in its row, Cancel and "Exit
   tour" as buttons, one link hover, "← Main menu" on every page, "Close" as a word, sentence-case
   labels, gold on a viewer that is a choice, the settings popover's headings, the smallest buttons
   at `--text-sm`. Item 10 was partly a misreading: the decision banner was never dark, its gold
   ring pulses (`.decision-banner::after`) and the screenshots caught it at both ends. Left from
   these: the help callout's "×" is the site's one bare × (a callout, not a dialog); the deck
   builder's row buttons (☆ − + ×) are still about 26x20; `.db-list-head` and a few other section
   labels are `--text-sm` where most are `--text-xs`.

Page by page:

13-15, 17, 18, 21, 22. Landed 2026-11-21 (`COMPLETED.md`): one page-title size (`--text-2xl`), the
   deck builder's chips capitalised, the library's printings rows drawn as rows, the deck builder's
   legal notice at the foot of its column, the lobby's "other" life box themed and "✓ Ready" under
   another seat, a targetable player panel tinting under the pointer, and a finished game's top bar
   and bottom strip.

Three are left, each a call for the user rather than a miss:

16. **The deck builder's hover preview** is the app's own text card where the library shows the
    card's image, and it opens over the rows beside the one hovered. The text card is instant and
    the image is a network load on every hover; which the builder should show is a product choice.
    Moving it off the list (to the side of the pane) is the smaller half.
19. **Card faces in a game.** Hand cards put the art above the name (`.card-tile.art-first`);
    board tiles, the zone viewer's cards and hover previews put the name above the art. The hand's
    layout reads as deliberate (the fan shows each card's top edge), so it was left.
20. **Corner radii in a game.** Board tiles 5px (`.mini-tile`), hand cards and commander tiles
    8px; the stack's "PROMPTED BY" label and targets (`.stack-entry-label`, `.stack-targets`), the
    dice caption and the zone viewer's gold pill (`--pill`) are 999px pills on an otherwise square
    interface. The pills are a family of their own (labels floating over cards), so squaring them
    is a look to choose, not a stray rule.
