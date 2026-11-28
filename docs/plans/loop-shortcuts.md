# Loop shortcuts: "repeat this N times" (rule 732.2)

Status: **shipped** (2026-11-28). The user approved building it after the combo-lines work
(`combo-lines.md`): bots played loops one action at a time, which was slow to watch, and a
person had no way to repeat a loop at all.

## The rule

- **732.2a:** the player with priority may suggest a shortcut, a sequence of game choices for
  all players that may legally be taken, which may be "a loop that repeats a specified number of
  times". It can't include conditional actions, and it must end where a player has priority.
- **732.2b:** each other player, in turn order after the proposer, accepts it or shortens it by
  naming a place where they'll make a different choice.
- **732.2c:** the game then advances to the last proposed end point.

## The shape

**The player marks the loop, then repeats it.**
- `{ type: "mark-loop" }`, at their priority with nothing waiting: the engine notes the position
  (`loopSignature`) and records the player's own actions from then on (`GameState.loopMark`).
- They play the loop once by hand.
- Back at a position with the same signature, at their priority, they're offered
  `propose-shortcut` with the steps they made, and send `{ type: "propose-shortcut", times }`.

Why a mark, and no automatic detection of a loop: noticing one unaided means computing a
position's signature after every action, in every game and in every bot simulation, millions a
game. With a mark, the engine records only while one is set and compares two signatures. And
it's how the rule reads: the player describes the sequence.

**The signature** is what must come round the same for the moves to be the same moves:
- every non-token permanent's name, controller, tapped state, attachment and damage;
- the proposer's other non-token cards by zone (hand, graveyard, exile, command);
- the stack's names, and the decision waiting.

What a loop gains (tokens, counters, life, mana, cards in an opponent's graveyard) isn't in it.

**The others answer** (`answer-shortcut`, a decision of its own), in turn order: accept, or
`stopAfter: k`, at most k repeats. The shortened end is the end of the k-th repeat, a point
where the proposer has priority, rather than the exact place the player named (732.2b). The
player who shortened gets priority at their next chance in the following repeat, as they would
have, if the proposer carries on by hand. So the outcome is the same, and the decision stays
one number rather than a position inside a loop.

**The repeat.** Each recorded step is played again, matched by what it did. Its object ids
are taken where those objects are still the same ones, else the newest object of the same name,
token or not, controller and zone, as the step recorded them (`remapLoopStep`). The other
players pass. The repeat stops early, with the game where it is:
- when a step has no match, or the engine refuses it;
- when another player faces a decision, since the shortcut can't include their choices;
- when the position after a repeat no longer has the marked signature;
- when the game ends.

All of it happens inside the dispatch of the last answer (or of the proposal, with no one else
to ask), so it is one input: every copy of a room plays the same repeat, and a game record
replays it.

**Bots** accept every shortcut. A bot playing a combo line proposes one when its line repeats
a cycle three times or more (`combo-lines.ts`), and plays the rest of its line from there.

## Not built

- Shortcuts that cross a step or turn, nested loops, and loops of several players' choices. The
  rule allows them, but a mark lasts one step of one turn and records one player.
- A bot that shortens a proposal so it can respond (it could, with an answer it would cast).
