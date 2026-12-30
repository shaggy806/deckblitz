// What `card-strength.mjs` reads out of its games. A row is one game: who won
// (`win`, a seat), who went out when (`out`), the first cards each seat would
// see (`deal`: its opening hand `h` and the top of its library `l`, as places
// in the run's list of entries, -1 for any other card) and, over real decks,
// which deck each seat had (`decks`).

/** A card counts for a seat dealt it in its opening hand or its next eight draws. */
export const DEEP = 8;

/** The seats of the usual spread counted beside a card's own (`effects`). */
const SPREAD_PRIOR = 20;

const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

/** How a seat did: the win, or nothing. */
export const won = (row, seat) => (row.win === seat ? 1 : 0);

/**
 * How a seat did with something for lasting: 1 for the win, then 0.4, 0.15
 * and 0. For a screen of a few thousand games: at 2,600 its list goes with who
 * wins 10,000 others at 0.76, where the wins' own does at 0.73; by 10,000
 * there is nothing between them (2026-12-29).
 */
export const placed = (row, seat) => {
  if (row.win === seat) return 1;
  const until = (other) => row.out[other] || Infinity;
  const later = row.out.filter((_, other) => other !== seat && other !== row.win && until(other) > until(seat)).length;
  return [0.4, 0.15, 0][later] ?? 0;
};

/**
 * What each entry does to its player's chance of winning, in points: how often
 * the seats the shuffle dealt it to won, against the seats it didn't. Only the
 * shuffle decides who is dealt a card, so nothing a player did is mixed in.
 * That is not so of the seats that *cast* it: they had lived to its mana, and
 * by that count every seven-drop is a bomb.
 *
 * (Not quite only the shuffle: the hands are the kept ones, and a dear card is
 * in fewer of those than it was dealt to. Counted from the hands before any
 * mulligan, no cost's cards move by 0.3 of a point.)
 *
 * Over real decks a card is always in the same few, so a seat is set against
 * the other seats of its own deck over the run, not against the table.
 *
 * `n` seats were dealt it, `points` is the effect and `error` its 95% range.
 * The spread among those seats is taken with {@link SPREAD_PRIOR} more of the
 * usual kind: thirty-one that all lost have none of their own, and a card so
 * dealt read as -23.6 ± 1.3 (2026-12-30).
 * `by` is what is counted (`won`, or `placed`).
 */
export function effects(entries, rows, { deep = DEEP, only = () => true, by = won } = {}) {
  const usual = usualOf(rows, by);
  const wider = besideItsDeck(entries.length, rows, deep);
  const sum = new Float64Array(entries.length);
  const squares = new Float64Array(entries.length);
  const seen = new Float64Array(entries.length);
  let total = 0;
  let spread = 0;
  let seats = 0;
  for (const row of rows) {
    if (!only(row)) continue;
    row.deal.forEach((dealt, seat) => {
      const over = by(row, seat) - usual(row, seat);
      total += over;
      spread += over * over;
      seats += 1;
      for (const at of [...dealt.h, ...dealt.l.slice(0, deep)]) {
        if (at < 0) continue;
        const gap = over * wider(row, seat, at);
        sum[at] += gap;
        squares[at] += gap * gap;
        seen[at] += 1;
      }
    });
  }
  return entries.map((name, at) => {
    const n = seen[at];
    const with_ = n > 0 ? sum[at] / n : 0;
    // Over real decks the seats without it are its deck's own, and in the gap already.
    const without = rows[0]?.decks !== undefined ? 0 : (total - sum[at]) / Math.max(1, seats - n);
    const variance = n > 1 ? (squares[at] - n * with_ * with_ + (SPREAD_PRIOR * spread) / seats) / (n - 1 + SPREAD_PRIOR) : NaN;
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

/**
 * The entries that go with the games `is` picks out: of the games some seat
 * cast each in, the share it picks (`share`, in percent), where that is far
 * past the usual (`z`, in standard errors). Read these before the list. The
 * draws and the games cut short aren't in it, and that is where two
 * Charismatic Conquerors drawing one game in three was hidden (2026-12-29).
 */
export function goesWith(entries, rows, is, { atLeast = 100, clear = 5 } = {}) {
  const cast = new Float64Array(entries.length);
  const picked = new Float64Array(entries.length);
  for (const row of rows) {
    const hit = is(row) ? 1 : 0;
    for (const at of new Set((row.cast ?? []).flatMap((seat) => Object.keys(seat)))) {
      cast[at] += 1;
      picked[at] += hit;
    }
  }
  const usual = rows.filter(is).length / Math.max(1, rows.length);
  return entries
    .map((name, at) => ({ name, share: (100 * picked[at]) / Math.max(1, cast[at]), n: cast[at], z: (picked[at] - cast[at] * usual) / Math.sqrt(Math.max(1e-9, cast[at] * usual * (1 - usual))) }))
    .filter((x) => x.n >= atLeast && x.z >= clear)
    .sort((a, b) => b.z - a.z);
}

/**
 * Over real decks a deck's own share of wins has the seats dealt the card in
 * it too. Set against the rest of the deck's seats the gap is wider by this
 * much: about a sixth, a card being dealt early to one seat in seven.
 */
function besideItsDeck(count, rows, deep) {
  if (rows[0]?.decks === undefined) return () => 1;
  const seats = new Map();
  const dealt = new Map();
  for (const row of rows) {
    row.deal.forEach(({ h, l }, seat) => {
      const deck = row.decks[seat];
      if (!dealt.has(deck)) dealt.set(deck, new Float64Array(count));
      seats.set(deck, (seats.get(deck) ?? 0) + 1);
      for (const at of [...h, ...l.slice(0, deep)]) if (at >= 0) dealt.get(deck)[at] += 1;
    });
  }
  return (row, seat, at) => {
    const all = seats.get(row.decks[seat]);
    return all / Math.max(1, all - dealt.get(row.decks[seat])[at]);
  };
}

/** What a seat would do if its cards said nothing: its deck's own share over the run, or its place's. */
function usualOf(rows, by) {
  const byDeck = rows[0]?.decks !== undefined;
  const key = (row, seat) => (byDeck ? row.decks[seat] : seat);
  const tally = new Map();
  for (const row of rows) {
    for (let seat = 0; seat < row.deal.length; seat += 1) {
      const t = tally.get(key(row, seat)) ?? { won: 0, played: 0 };
      t.won += by(row, seat);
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
