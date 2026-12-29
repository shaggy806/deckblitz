// What `card-strength.mjs` reads out of its games. A row is one game: who won
// (`win`, a seat), who went out when (`out`), the first cards each seat would
// see (`deal`: its opening hand `h` and the top of its library `l`, as places
// in the run's list of entries, -1 for any other card) and, over real decks,
// which deck each seat had (`decks`).

/** A card counts for a seat dealt it in its opening hand or its next eight draws. */
export const DEEP = 8;

const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

/**
 * What each entry does to its player's chance of winning, in points: how often
 * the seats the shuffle dealt it to won, against the seats it didn't. Only the
 * shuffle decides who is dealt a card, so nothing a player did is mixed in.
 * That is not so of the seats that *cast* it: they had lived to its mana, and
 * by that count every seven-drop is a bomb.
 *
 * Over real decks a card is always in the same few, so a seat is set against
 * how its own deck does over the run, not against the table.
 *
 * `n` seats were dealt it, `points` is the effect and `error` its 95% range.
 */
export function effects(entries, rows, { deep = DEEP, only = () => true } = {}) {
  const usual = usualOf(rows);
  const sum = new Float64Array(entries.length);
  const squares = new Float64Array(entries.length);
  const seen = new Float64Array(entries.length);
  let total = 0;
  let seats = 0;
  for (const row of rows) {
    if (!only(row)) continue;
    row.deal.forEach((dealt, seat) => {
      const over = (row.win === seat ? 1 : 0) - usual(row, seat);
      total += over;
      seats += 1;
      for (const at of [...dealt.h, ...dealt.l.slice(0, deep)]) {
        if (at < 0) continue;
        sum[at] += over;
        squares[at] += over * over;
        seen[at] += 1;
      }
    });
  }
  return entries.map((name, at) => {
    const n = seen[at];
    const with_ = n > 0 ? sum[at] / n : 0;
    const without = (total - sum[at]) / Math.max(1, seats - n);
    const variance = n > 1 ? (squares[at] - n * with_ * with_) / (n - 1) : NaN;
    return { name, n, points: 100 * (with_ - without), error: 196 * Math.sqrt(variance / Math.max(1, n)) };
  });
}

/**
 * For each entry, of the seats dealt it early, how often those that cast it
 * won (`cast`, in percent) against those that didn't (`held`), and the gap
 * (`points`, with its 95% `error`). Not what the card is worth: whoever lives
 * to cast a card was doing well, so nearly every gap is well above nothing.
 * One below it is a card the player hurts itself with, or casts from behind.
 */
export function castAgainstHeld(entries, rows, { deep = DEEP, atLeast = 30 } = {}) {
  const tally = entries.map(() => ({ cast: 0, castWon: 0, held: 0, heldWon: 0 }));
  for (const row of rows) {
    row.deal.forEach((dealt, seat) => {
      const won = row.win === seat ? 1 : 0;
      for (const at of new Set([...dealt.h, ...dealt.l.slice(0, deep)])) {
        if (at < 0) continue;
        const how = row.cast?.[seat]?.[at] === undefined ? "held" : "cast";
        tally[at][how] += 1;
        tally[at][`${how}Won`] += won;
      }
    });
  }
  return entries.flatMap((name, at) => {
    const t = tally[at];
    if (t.cast < atLeast || t.held < atLeast) return [];
    const [cast, held] = [t.castWon / t.cast, t.heldWon / t.held];
    const error = 196 * Math.sqrt((cast * (1 - cast)) / t.cast + (held * (1 - held)) / t.held);
    return [{ name, cast: 100 * cast, held: 100 * held, points: 100 * (cast - held), error }];
  });
}

/**
 * What each entry of `list` (from `effects`) adds once it is cast (`cast`, with
 * its 95% `castError`), over a card worth `blank` points: what being dealt it
 * adds, shared over the times that ended in a cast (`share`), a card never cast
 * taken for a blank. Being dealt a card favours the cheap ones: a seven-drop
 * dealt early is cast little more than half the time. `null` for a card cast
 * less than a quarter of the times it was dealt, too seldom to say.
 */
export function onceCast(list, rows, blank, { deep = DEEP } = {}) {
  const dealt = new Map();
  const cast = new Map();
  for (const row of rows) {
    row.deal.forEach(({ h, l }, seat) => {
      for (const at of new Set([...h, ...l.slice(0, deep)])) {
        if (at < 0) continue;
        dealt.set(at, (dealt.get(at) ?? 0) + 1);
        if (row.cast?.[seat]?.[at] !== undefined) cast.set(at, (cast.get(at) ?? 0) + 1);
      }
    });
  }
  return list.map((x, at) => {
    const share = (cast.get(at) ?? 0) / Math.max(1, dealt.get(at) ?? 0);
    return share < 0.25 ? { ...x, share, cast: null, castError: null } : { ...x, share, cast: (x.points - blank) / share, castError: x.error / share };
  });
}

/** What a seat would win if its cards said nothing: its deck's own share over the run, or its place's. */
function usualOf(rows) {
  const byDeck = rows[0]?.decks !== undefined;
  const key = (row, seat) => (byDeck ? row.decks[seat] : seat);
  const tally = new Map();
  for (const row of rows) {
    for (let seat = 0; seat < row.deal.length; seat += 1) {
      const t = tally.get(key(row, seat)) ?? { won: 0, played: 0 };
      t.won += row.win === seat ? 1 : 0;
      t.played += 1;
      tally.set(key(row, seat), t);
    }
  }
  return (row, seat) => {
    const t = tally.get(key(row, seat));
    return t.won / t.played;
  };
}

/** `list` with `best`: each effect drawn in towards the middle by as much as
 * its error is of the spread, so that the top of a list isn't its luckiest. */
export function shrunk(list) {
  const middle = mean(list.map((x) => x.points));
  const spread = Math.max(0.05, mean(list.map((x) => (x.points - middle) ** 2)) - mean(list.map((x) => (x.error / 1.96) ** 2)));
  return list.map((x) => ({ ...x, best: middle + ((x.points - middle) * spread) / (spread + (x.error / 1.96) ** 2) }));
}

/** How well the list would come out the same again (1: exactly): two halves of
 * the games set against each other, and what that makes the whole's. */
export function repeats(entries, rows, among = () => true) {
  const half = (odd) => effects(entries, rows, { only: (row) => row.g % 2 === odd });
  const [a, b] = [half(0), half(1)];
  const both = a.map((x, i) => [x, b[i]]).filter(([x, y]) => among(x.name) && x.n > 5 && y.n > 5);
  const [x, y] = [both.map(([p]) => p.points), both.map(([, q]) => q.points)];
  const [mx, my] = [mean(x), mean(y)];
  const cross = mean(x.map((v, i) => (v - mx) * (y[i] - my)));
  const r = cross / Math.sqrt(mean(x.map((v) => (v - mx) ** 2)) * mean(y.map((v) => (v - my) ** 2)));
  return (2 * r) / (1 + r);
}
