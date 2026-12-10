# Client / UI gaps

The detail behind `BACKLOG.md`'s "Client / UI" items: what the client can't show or ask yet,
and the cleanups found along the way. `BACKLOG.md` keeps one line per item under the same bold
title; when one lands, delete it here and move its `BACKLOG.md` line to `COMPLETED.md`. The animation follow-ups are in
`docs/plans/legibility-of-play.md`, "Follow-ups".

- **What the lobby break-test left** (found 2026-12-10, trying to break joining, reloading and restarting with wire scripts and real pages; what it fixed is in `COMPLETED.md`). (1) **The host can't free the seat of a readied player who has gone.** The seat is held for their token, and gets a stand-in bot at the start; `PendingRoom.removeSeat` refuses a claimed seat, so the place can't go to someone else. Wants a host-only remove on a seat that is `claimed && !online`. (2) **A tab whose seat moved to another tab keeps its stopped board.** It is told by a notice that stays (`notice.sticky`), but the board under it is the game as it stood, and at a table its copy still takes clicks the server then refuses ("you aren't seated"). An overlay with "Play here" (a reload does it today) would be clearer. (3) **A watcher's reload forgets it was watching** (`watchingRef` in `useNetworkGame.ts` lives as long as the page): the page comes back to the seat screen, Spectate to press again. It was a watcher's only way to a seat until "Take it" landed, so `sessionStorage` could keep it now. (4) **The creator's host role is lost with a closed tab.** The host token is the tab's (`sessionStorage`); a creator back in a new tab gets their seat (the browser's kept token, `net/seatStore.ts`) but the role only as the first seated person (`HostRole.current`'s fallback), which is someone else when the creator doesn't sit first. Keeping the host token beside the seat's would need the seat's rule on the server too: `HostRole.bind` takes the role from a host who is connected. (5) Only on the wire: a second `start-game` for a room that has started answers "room X has already started" (the page's own button is guarded).
- **What the seat takeover left** (found 2026-12-10, building "Take this seat" on an Away seat of a game under way; `COMPLETED.md` has what was built). (1) **A seat whose device died without closing its connection reads "Playing".** A seat is taken over only while no connection is in it, and the server learns a device is gone only when its socket closes: nothing sends a ping (`transport.ts` none, the page none). A phone that lost its signal, or went to sleep without a close, keeps the seat until the connection times out somewhere between it and the server; how long that is on the live site, behind Cloudflare's tunnel, hasn't been measured. Wants `ws` pings from `transport.ts` every 20 seconds or so and a `terminate()` after a missed pong (a browser answers a ping by itself). Not built with the takeover because a heartbeat the tunnel doesn't carry would drop every healthy connection, and that can't be tried from a dev machine: ship it logging missed pongs first, and end connections on them only once the log shows none for players who are there. (2) **A watcher isn't offered an Away seat.** The offer is on the seat screen, which a page that pressed Spectate has left: it goes back to the main menu and opens the link again. (3) **The device put out of its seat lands in two places.** At a table it watches, under a notice that stays (its copy is told it has no seat); a game on the server shows it the seat screen with the refusal as an error that fades. From the seat screen the seat can be taken back when it is free; from the board that takes a reload. One should become the other. (4) **The creator's host role stays with the tab put out.** While that tab is connected to a game on the server it is still the host (`HostRole.bind` goes by the host token, which the device taking the seat doesn't have), though it only watches, so a rematch is its to deal; with it gone the role falls to the first connected seat as ever. A table names its host by seat, so there the device that took the creator's seat is the host. (5) **A phone's double-tap hasn't been checked.** The second click of a double-click on "Take this seat" lands where "Take it" has just appeared, and is ignored by its click count (`detail > 1`, `SeatBoard.tsx`), which a mouse sets and Playwright's double-click does; whether a phone's double-tap counts the same way hasn't been tried on a real one. Ignoring any answer within half a second of the question would cover it whatever the browser says (the browser tests then need a pause before they confirm).
- **Commanders on the seats of a game under way** (asked 2026-12-10 by the user, who saw the takeover's screenshots: four seats, each an empty box reading "In the game"). The waiting room's seat board draws each seat's commander art and deck name from `SeatStatus.deck` (`name`, and `commanders` with their printings), which `PendingRoom` fills from the seat's claim. A started `Room` reports `deck: null` for every seat (`Room.seatStatuses`; the protocol's comment says nothing needs it once the game itself is visible, written before a game under way had a seat screen), so `SeatBoard` has nothing to draw and `DeckSlot`'s `inPlay` says "In the game". Wanted: every seat of a game under way shows its commander or commanders as the waiting room did, on the seat screen a link opened mid-game gets and wherever else the seats are listed. Commanders are public (the command zone), so nothing hidden is given away. What it needs: the room keeps each seat's deck name and commanders through `RoomManager.promote` and a rematch; a table carries them to every copy (its recipe's seats have the decks; `TableCopy` would read them); `Room.seatStatuses` reports them; and `DeckSlot` draws a deck for `inPlay` without making it look like one to change. A bot's seat and a stand-in's have a deck too. Look at the watcher's board and the seat screen at a full table while there.
- **Watching a blitz or other local game from another device** (asked 2026-12-10 by the user: to explore what it would take; nothing is designed, and what follows is a first read of the code, not a plan). A game in the player's own browser (a blitz; a lobby of the host and bots, which `lobby/localStart.ts` moves into the host's worker unless someone is already watching) is a room in that tab's worker (`docs/plans/local-rooms.md`): the server holds nothing of it, so it has no code another device could open, and a blitz never shows one. Where to start: a game on its players' devices already takes watchers, since a table deals any device that comes to it the host's state and sends it every input after (`tables.ts`, `table-start`'s `state`, `docs/plans/replicated-rooms.md`), and a lobby with someone watching already starts as a table rather than as a local game. So the question is mostly how a local game under way becomes a table: the worker's room would hand the server its recipe, a code and its place in the game (a state, where a table today begins at an empty log), the host's tab becoming the one device with a seat, and the page would need a "let others watch" that shows the link. To settle before building: whether every local game registers at its start or only when the player asks; what the server then holds for a game nobody watches (a local game costs it nothing today, which is why blitzes are local); what a watcher sees of the hands (a spectator's view shows none); and what becomes of the watchers when the host's tab closes, since nobody else holds a seat.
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
  **Re-measured 2026-12-09** (FOURP's 8 cards, the tray raised by the pointer): the raised fan's
  bottom edge sits at or just above the bar's top at 1280x720, 1366x768, 1440x900, 1536x864,
  1600x900 and 1920x1080, so no raised card is under it and the drop is gone. What's left is the
  lowered peek: at 1366x768 the bar (x 992-1348, y 723-753) covers the 7th and 8th cards' peek
  (y 726-768), and the hover band under it is reachable only below the bar. The fixes left each
  cost something: lifting the bar above the peek (about 60px at 1366x768) moves it, and the
  decision banner that shares its corner, over the bottom-right seat's rail in a 4-player
  layout; drawing the peek over the bar hides Pass's lower half until the pointer moves.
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
"keep checking other games" and "fix the remaining prompt issues too"). `npm run prompts` over every
kept game from 2026-11-22 to 11-30 (393 games, 1,350 different screens) found 19 kinds of prompt
that mislead or leave out what a player needs. None is open: the same day's fixes and Tainted
Pact's named card (2026-12-01) are in `COMPLETED.md`.

*Looked into and not findings*: a "may" sacrifice or discard with no decline button (Braids,
Springbloom Druid, Formidable Speaker; each was asked as a Yes/No first); Tana and Queen Marchesa
"naming the wrong card" (granted abilities — now named "(from Cultist of the Absolute)"); Copy
Enchantment's "click what it enchants" (it entered as a copy of an Aura); a mulligan of "8 cards"
(one was Nykthos, Shrine to Nyx); "All attack" against "Select all" (the button says "Select all"
only while some attackers still need a defender picked); "Number" on the number picker and
Galvanic Discharge's energy (the reader flattened a label and a symbol); a "?" card and copies
named by what they copy (the review's reader, fixed).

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
