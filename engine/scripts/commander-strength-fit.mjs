// The fit behind `commander-strength.mjs`: a strength for each deck without its
// commander, and what the commander adds to it, from who finished ahead of whom.
//
// Under Plackett-Luce, one seat finishes ahead of another with the chance
// e^a / (e^a + e^b) whoever else is at the table, and wins with e^a over the sum
// of them all. So every pair of seats with an order between them is an answer,
// and the pairs of a game, which aren't independent, are taken together for the
// errors, with those of the same deal played the other way round (`row.deal`).
//
// The best of a hundred noisy numbers is mostly luck. So the decks are fitted
// twice: once each for itself, which says how much decks and commanders differ
// at all once chance is allowed for, and again with every one drawn to the
// average as far as that (an empirical Bayes fit): a commander stands out by
// what its own games say, and by less the fewer they are.

/** The first fit's pull of each strength and addition towards 0, as pairs'
 * worth: enough to keep a deck of few games finite. */
const PULL = 0.5;
/** The least that decks are taken to differ by, so that none is taken for certain. */
const LEAST_SPREAD = 0.03;
const STEPS = 12;
/** Tables of three others drawn to turn a strength into a share of wins. */
const TABLES = 4000;

/** When each seat left: later is better, and the winner never did. */
const left = (row, seat) => (row.win === seat ? Infinity : row.out[seat] > 0 ? row.out[seat] : 1e6);

/** `x` with `matrix * x = vector`, for a symmetric positive `matrix`; many vectors at once (columns). */
function solve(matrix, columns) {
  const n = matrix.length;
  const L = matrix.map((row) => Float64Array.from(row));
  for (let j = 0; j < n; j += 1) {
    for (let k = 0; k < j; k += 1) {
      const f = L[j][k];
      if (f !== 0) for (let i = j; i < n; i += 1) L[i][j] -= L[i][k] * f;
    }
    const d = Math.sqrt(L[j][j]);
    for (let i = j; i < n; i += 1) L[i][j] /= d;
  }
  return columns.map((column) => {
    const x = Float64Array.from(column);
    for (let i = 0; i < n; i += 1) {
      for (let k = 0; k < i; k += 1) x[i] -= L[i][k] * x[k];
      x[i] /= L[i][i];
    }
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let k = i + 1; k < n; k += 1) x[i] -= L[k][i] * x[k];
      x[i] /= L[i][i];
    }
    return x;
  });
}

/** `games` (each seat's places in `theta`, and the pairs in order) fitted, an
 * order counting `weight`, each number pulled to `prior.mean` by `prior.pull`. */
function fitted(games, size, weight, prior, start) {
  const theta = Float64Array.from(start);
  const at = (places) => places.reduce((sum, i) => sum + theta[i], 0);
  let curve;
  for (let step = 0; step < STEPS; step += 1) {
    const slope = new Float64Array(size);
    curve = Array.from({ length: size }, () => new Float64Array(size));
    for (let i = 0; i < size; i += 1) {
      slope[i] -= prior.pull[i] * (theta[i] - prior.mean[i]);
      curve[i][i] += prior.pull[i];
    }
    for (const { of, pairs } of games) {
      for (const [a, b] of pairs) {
        const p = 1 / (1 + Math.exp(at(of[b]) - at(of[a])));
        const w = p * (1 - p) * weight;
        const terms = [...of[a].map((i) => [i, 1]), ...of[b].map((i) => [i, -1])];
        for (const [i, s] of terms) {
          slope[i] += s * (1 - p) * weight;
          for (const [j, t] of terms) curve[i][j] += s * t * w;
        }
      }
    }
    const [move] = solve(curve, [slope]);
    let most = 0;
    for (let i = 0; i < size; i += 1) {
      theta[i] += move[i];
      most = Math.max(most, Math.abs(move[i]));
    }
    if (most < 1e-6) break;
  }
  return { theta, curve, at };
}

/** The fit of `rows` (`decks`, `on`, `win`, `out`, `deal`) for `n` decks:
 * `theta`, each deck's strength and then each commander's addition, `curve`,
 * whose inverse is how sure of them it is, and `spread`, how much the decks and
 * the commanders differ (a standard deviation each). */
export function fitOrder(rows, n) {
  const size = 2 * n;
  const games = rows.map((row) => {
    const pairs = [];
    for (let a = 0; a < row.decks.length; a += 1) {
      for (let b = 0; b < row.decks.length; b += 1) if (left(row, a) > left(row, b)) pairs.push([a, b]);
    }
    return { deal: row.deal ?? row.g, of: row.decks.map((d, seat) => (row.on[seat] === 1 ? [d, n + d] : [d])), pairs };
  });
  const zero = new Float64Array(size);
  const alone = fitted(games, size, 1, { mean: zero, pull: zero.map(() => PULL) }, zero);
  // How far the numbers really vary from game to game (the sandwich), against
  // what they would if a game's six orders were six answers.
  const deals = new Map();
  for (const { deal, of, pairs } of games) {
    const g = deals.get(deal) ?? new Map();
    for (const [a, b] of pairs) {
      const p = 1 / (1 + Math.exp(alone.at(of[b]) - alone.at(of[a])));
      for (const i of of[a]) g.set(i, (g.get(i) ?? 0) + 1 - p);
      for (const i of of[b]) g.set(i, (g.get(i) ?? 0) - 1 + p);
    }
    deals.set(deal ?? Symbol("alone"), g);
  }
  const between = Array.from({ length: size }, () => new Float64Array(size));
  for (const g of deals.values()) for (const [i, x] of g) for (const [j, y] of g) between[i][j] += x * y;
  const inverse = solve(alone.curve, alone.curve.map((_, i) => Float64Array.from(alone.curve, (_row, j) => (i === j ? 1 : 0))));
  const real = inverse.map((h) => {
    let sum = 0;
    for (let i = 0; i < size; i += 1) {
      let inner = 0;
      for (let j = 0; j < size; j += 1) inner += between[i][j] * h[j];
      sum += h[i] * inner;
    }
    return Math.max(1e-9, sum);
  });
  const mean = (list) => list.reduce((sum, x) => sum + x, 0) / list.length;
  const part = (list, k) => Array.from(list.slice(k * n, (k + 1) * n));
  const prior = { mean: new Float64Array(size), pull: new Float64Array(size) };
  const spread = [0, 1].map((k) => {
    const own = part(alone.theta, k);
    const middle = mean(own);
    const by = Math.sqrt(Math.max(LEAST_SPREAD ** 2, mean(own.map((x) => (x - middle) ** 2)) - mean(part(real, k))));
    for (let i = 0; i < n; i += 1) {
      prior.mean[k * n + i] = middle;
      prior.pull[k * n + i] = 1 / by ** 2;
    }
    return by;
  });
  // An order counts for as much of an answer as it is: apart for the additions,
  // which the same deal both ways says more of.
  const weight = mean(part(inverse.map((h, i) => h[i]), 1)) / mean(part(real, 1));
  const { theta, curve } = fitted(games, size, weight, prior, alone.theta);
  return { theta, n, curve, spread, alone: alone.theta, field: Array.from({ length: n }, (_, d) => theta[d] + theta[n + d]) };
}

/** The error of `theta · weights`, 95%. */
function errorOf(fit, weights) {
  const vector = new Float64Array(fit.theta.length);
  for (const [i, w] of weights) vector[i] = w;
  const [h] = solve(fit.curve, [vector]);
  return 1.96 * Math.sqrt(Math.max(0, weights.reduce((sum, [i, w]) => sum + w * h[i], 0)));
}

let tables = null;
/** The share of games a deck of strength `s` wins against three of the others with their commanders. */
function shareAt(fit, s, own) {
  if (tables === null || tables.n !== fit.n) {
    let seed = 1;
    const roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    tables = { n: fit.n, of: Array.from({ length: TABLES }, () => Array.from({ length: 3 }, () => Math.floor(roll() * fit.n))) };
  }
  let sum = 0;
  let count = 0;
  const me = Math.exp(s);
  for (const others of tables.of) {
    if (others.includes(own)) continue;
    count += 1;
    sum += me / (me + others.reduce((x, d) => x + Math.exp(fit.field[d]), 0));
  }
  return sum / count;
}

/** Deck `d` with its commander and without, in share of games won, what the
 * commander adds, and the errors of the first and the last. */
export function winShare(fit, d) {
  const { theta, n } = fit;
  const [on, off] = [shareAt(fit, theta[d] + theta[n + d], d), shareAt(fit, theta[d], d)];
  // A point of strength in share of wins, where the deck stands.
  const slope = (s) => (shareAt(fit, s + 0.05, d) - shareAt(fit, s - 0.05, d)) / 0.1;
  const between = theta[n + d] === 0 ? slope(theta[d]) : (on - off) / theta[n + d];
  return {
    on, off, adds: on - off,
    onError: slope(theta[d] + theta[n + d]) * errorOf(fit, [[d, 1], [n + d, 1]]),
    addsError: between * errorOf(fit, [[n + d, 1]]),
  };
}
