// Risk and return statistics for daily price series.
// Crypto trades every day, so annualisation uses 365 periods.

export const PERIODS_PER_YEAR = 365;

const validPrice = x => Number.isFinite(x) && x > 0;

export function logReturns(prices) {
  const out = [];
  for (let i = 1; i < prices.length; i++) {
    const a = prices[i - 1], b = prices[i];
    if (validPrice(a) && validPrice(b)) out.push(Math.log(b / a));
  }
  return out;
}

export function mean(xs) {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN;
}

export function stdev(xs) {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Annualised volatility of daily log returns. */
export function annualisedVol(prices) {
  return stdev(logReturns(prices)) * Math.sqrt(PERIODS_PER_YEAR);
}

/** Simple return from first to last price. */
export function totalReturn(prices) {
  if (prices.length < 2 || !(prices[0] > 0)) return NaN;
  return prices[prices.length - 1] / prices[0] - 1;
}

/** Largest peak-to-trough fall, as a negative fraction, with the indexes where it happened. */
export function maxDrawdown(prices) {
  let peak = -Infinity, peakIdx = 0, best = 0, from = 0, to = 0;
  prices.forEach((p, i) => {
    if (p > peak) { peak = p; peakIdx = i; }
    const dd = p / peak - 1;
    if (dd < best) { best = dd; from = peakIdx; to = i; }
  });
  return { drawdown: best, peakIndex: from, troughIndex: to };
}

/** Keep only the dates both series share, in order. Series are {t: [...], p: [...]}. */
export function align(a, b) {
  const mb = new Map(b.t.map((t, i) => [t, b.p[i]]));
  const x = [], y = [];
  a.t.forEach((t, i) => { if (mb.has(t)) { x.push(a.p[i]); y.push(mb.get(t)); } });
  return [x, y];
}

export function correlation(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return NaN;
  const mx = mean(xs.slice(0, n)), my = mean(ys.slice(0, n));
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** Beta of an asset's returns against a benchmark's returns. */
export function beta(assetReturns, marketReturns) {
  const n = Math.min(assetReturns.length, marketReturns.length);
  if (n < 3) return NaN;
  const a = assetReturns.slice(0, n), m = marketReturns.slice(0, n);
  const ma = mean(a), mm = mean(m);
  let cov = 0, varm = 0;
  for (let i = 0; i < n; i++) { cov += (a[i] - ma) * (m[i] - mm); varm += (m[i] - mm) ** 2; }
  return varm ? cov / varm : NaN;
}

/** Pair returns only when the same adjacent endpoints are valid in both series. */
export function versus(asset, benchmark) {
  const index = new Map(benchmark.t.map((t, i) => [t, i]));
  const ra = [], rb = [];
  for (let i = 1; i < asset.t.length; i++) {
    const start = asset.t[i - 1], end = asset.t[i], j = index.get(end);
    if (!(j > 0) || benchmark.t[j - 1] !== start || start === end) continue;
    // A shared gap in the UTC calendar is still a multi-day return.
    if (/^\d{4}-\d{2}-\d{2}$/.test(end) && Date.parse(end) - Date.parse(start) !== 86400000) continue;
    const a0 = asset.p[i - 1], a1 = asset.p[i], b0 = benchmark.p[j - 1], b1 = benchmark.p[j];
    if (![a0, a1, b0, b1].every(validPrice)) continue;
    ra.push(Math.log(a1 / a0));
    rb.push(Math.log(b1 / b0));
  }
  return { correlation: correlation(ra, rb), beta: beta(ra, rb), days: ra.length };
}

// The input is an uninterrupted series of completed daily candles.
export function pegStats({p, source}) {
  if (!['Kraken', 'Coinbase', 'CoinPaprika'].includes(source) || !p.length) return null;
  let outside = 0, run = 0, longest = 0, worst = 0;
  for (const price of p) {
    if (!Number.isFinite(price) || price <= 0) return null;
    worst = Math.max(worst, Math.abs(price - 1));
    if (price < 0.99 || price > 1.01) {
      outside++;
      longest = Math.max(longest, ++run);
    } else run = 0;
  }
  return {outside, longest, worst};
}

/** Keep the last n days of a {t, p, ...} series. */
export function lastDays(series, n) {
  const k = Math.max(0, series.t.length - n - 1);
  const out = {};
  for (const key of Object.keys(series)) out[key] = Array.isArray(series[key]) ? series[key].slice(k) : series[key];
  return out;
}

// ---------------------------------------------------------------- tail risk and risk-adjusted return

/** Day-to-day simple returns, used for losses and portfolio arithmetic. */
export function simpleReturns(prices) {
  const out = [];
  for (let i = 1; i < prices.length; i++) {
    const a = prices[i - 1], b = prices[i];
    if (a > 0 && b > 0) out.push(b / a - 1);
  }
  return out;
}

/** Empirical quantile with linear interpolation between order statistics. */
export function quantile(xs, q) {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Historical one-day Value at Risk: the loss (as a positive fraction) exceeded on only (1 - level) of days. */
export function valueAtRisk(returns, level = 0.95) {
  return returns.length < 20 ? NaN : -quantile(returns, 1 - level);
}

/** Historical expected shortfall: the average loss on the days at or beyond the VaR threshold. */
export function expectedShortfall(returns, level = 0.95) {
  if (returns.length < 20) return NaN;
  const cut = quantile(returns, 1 - level);
  const tail = returns.filter(r => r <= cut);
  return -mean(tail);
}

/** Annualised Sharpe ratio of daily simple returns; rf is an annual rate. */
export function sharpe(returns, rf = 0) {
  const sd = stdev(returns);
  if (!(sd > 0)) return NaN;
  const excess = mean(returns) - rf / PERIODS_PER_YEAR;
  return excess / sd * Math.sqrt(PERIODS_PER_YEAR);
}

/** Annualised Sortino ratio: like Sharpe, but only falls below the risk-free rate count as risk. */
export function sortino(returns, rf = 0) {
  if (returns.length < 2) return NaN;
  const rfd = rf / PERIODS_PER_YEAR;
  const downside = Math.sqrt(mean(returns.map(r => Math.min(0, r - rfd) ** 2)));
  if (!(downside > 0)) return NaN;
  return (mean(returns) - rfd) / downside * Math.sqrt(PERIODS_PER_YEAR);
}

/** Annualised volatility over a trailing window, one value per price (null until the window is full). */
export function rollingVol(prices, window = 30) {
  if (!Number.isInteger(window) || window < 2) throw new RangeError('Need at least two returns');
  // Keep gaps in place. Compacting the returns first can pull future data into this window.
  return prices.map((_, i) => {
    if (i < window) return null;
    const returns = logReturns(prices.slice(i - window, i + 1));
    return returns.length === window ? stdev(returns) * Math.sqrt(PERIODS_PER_YEAR) : null;
  });
}

// ---------------------------------------------------------------- portfolios

/** Keep only the dates every series shares. Series are {t, p}. Returns {t, prices: [[...], ...]}. */
export function alignMany(series) {
  if (!series.length) return { t: [], prices: [] };
  const maps = series.map(s => new Map(s.t.map((t, i) => [t, s.p[i]])));
  const t = series[0].t.filter(d => maps.every(m => m.get(d) > 0));
  return { t, prices: maps.map(m => t.map(d => m.get(d))) };
}

/** A portfolio rebalanced to fixed weights every day. Weights are normalised to sum to 1.
 *  Returns the shared dates, daily simple returns and the value of 1 invested at the start. */
export function portfolio(series, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  const { t, prices } = alignMany(series);
  if (!(total > 0) || t.length < 2) return { t: [], returns: [], value: [] };
  const w = weights.map(x => x / total);
  const rets = prices.map(simpleReturns);
  const returns = rets[0].map((_, i) => rets.reduce((s, r, k) => s + w[k] * r[i], 0));
  const value = [1];
  returns.forEach(r => value.push(value[value.length - 1] * (1 + r)));
  return { t, returns, value };
}

/** Decompose daily losses on a common portfolio tail, including ties at the cutoff.
 * Amounts are fractions of a fixed starting notional, not realized dollar P&L. */
export function tailAttribution(series, weights, level = .95) {
  if (!series.length || series.length !== weights.length ||
      weights.some(w => !Number.isFinite(w) || w < 0) ||
      !Number.isFinite(level) || level <= 0 || level >= 1) return null;
  const total = weights.reduce((s, w) => s + w, 0);
  if (!(total > 0) || !Number.isFinite(total)) return null;
  const active = series.filter((_, i) => weights[i] > 0);
  const normalized = weights.filter(w => w > 0).map(w => w / total);
  const { t, prices } = alignMany(active);
  if (t.length < 21 || prices.some(ps => !ps.every(Number.isFinite))) return null;
  // Never report a multi-day move as a one-day loss.
  if (t.some((d, i) => i && Date.parse(d) - Date.parse(t[i - 1]) !== 86400000)) return null;
  const daily = prices.map(simpleReturns);
  const returns = daily[0].map((_, i) => daily.reduce((s, r, j) => s + normalized[j] * r[i], 0));
  const threshold = valueAtRisk(returns, level);
  const tail = [];
  returns.forEach((r, i) => {
    if (-r >= threshold) tail.push({
      date: t[i + 1], loss: -r,
      components: daily.map((rs, j) => -normalized[j] * rs[i]),
    });
  });
  tail.sort((a, b) => b.loss - a.loss);
  const contributions = normalized.map((_, j) => mean(tail.map(d => d.components[j])));
  return { t, daily, normalized, returns, threshold, tail, contributions,
    es: mean(tail.map(d => d.loss)) };
}

/** Minimum cash in 0.1 percentage point increments for an empirical daily VaR
 * budget. A constant zero-yield reserve scales every daily return equally. */
export function reserveForVaR(fullVaR, amount, budget) {
  if (![fullVaR, amount, budget].every(Number.isFinite) || amount <= 0 || budget < 0) return null;
  if (fullVaR <= 0 || fullVaR * amount <= budget) return 0;
  return Math.min(1000, Math.ceil(1000*(1-budget/(fullVaR*amount))-1e-10))/10;
}

/** Align both portfolios before measuring risk or compounding. */
export function compareMixes(coins, draft, base, level) {
  const used = coins.filter(c => draft.weights.get(c.id)>0 || base.weights.get(c.id)>0);
  const {t,prices} = alignMany(used.map(c=>c.h));
  if (t.length < 31) return null;
  function evaluate(mix) {
    const assets = used.map((c,i)=>({symbol:c.symbol, weight:mix.weights.get(c.id)||0, h:{t,p:prices[i]}}))
      .filter(c=>c.weight>0);
    const total = assets.reduce((sum,c)=>sum+c.weight,0);
    if (!(total>0) || !(mix.cash>=0 && mix.cash<=100)) return null;
    const full = tailAttribution(assets.map(c=>c.h),assets.map(c=>c.weight),level);
    if (!full) return null;
    const live = mix.cash===100 ? [] : assets.map(c=>({...c,weight:c.weight/total*(100-mix.cash)}));
    if (mix.cash>0) live.push({symbol:'Cash',weight:mix.cash,h:{t,p:t.map(()=>1)}});
    const series = live.map(c=>c.h), weights = live.map(c=>c.weight);
    return {assets:live, fullVaR:full.threshold, risk:mix.cash ? tailAttribution(series,weights,level) : full,
      port:portfolio(series,weights)};
  }
  const current=evaluate(draft), baseline=evaluate(base);
  return current && baseline ? {current,baseline} : null;
}
