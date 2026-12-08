import * as M from './metrics.js';
import { fetchMarkets, fetchHistory } from './sources.js';

const BTC = 'btc-bitcoin';

const REFRESH_MS = 120_000;
const $ = id => document.getElementById(id);

const state = {
  coins: [],          // current market data, normalised
  source: null,       // 'live' | 'snapshot'
  updated: null,      // Date of the market data
  snapshot: null,     // { generated, coins: {id: {symbol, name, t, p, v, m}} } or null
  histories: new Map(),
  selected: location.hash.slice(1) || BTC,
  range: 365,
  sort: { key: 'rank', dir: 1 },
  query: '',
  hideStable: false,
};

// ---------------------------------------------------------------- formatting

const usd = (x, opts = {}) => {
  if (x == null || !isFinite(x)) return '–';
  if (x === 0) return '$0';
  const a = Math.abs(x);
  const digits = a >= 1000 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 8;
  return '$' + x.toLocaleString('en-US', { minimumFractionDigits: opts.digits ?? digits, maximumFractionDigits: opts.digits ?? digits });
};
const big = x => {
  if (x == null || !isFinite(x)) return '–';
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [v, u] of units) if (Math.abs(x) >= v) return '$' + (x / v).toFixed(2) + u;
  return '$' + x.toFixed(0);
};
const pct = (x, digits = 1) => (x == null || !isFinite(x)) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(digits) + '%';
const pctPlain = (x, digits = 1) => (x == null || !isFinite(x)) ? '–' : (x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(digits) + '%';
const cls = x => (x > 0 ? 'up' : x < 0 ? 'down' : '');
const num = (x, d = 2) => (x == null || !isFinite(x)) ? '–' : (x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
const dateLabel = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- data

async function getJSON(url, timeout = 12_000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return await r.json();
  } finally { clearTimeout(t); }
}

/** Fill in what the live ticker lacks (30-day and 1-year change, sparkline) from saved history,
 *  and confirm stablecoins by their measured volatility. */
function enrich(c) {
  const h = state.snapshot?.coins[c.id] || state.histories.get(c.id);
  if (h && h.p.length > 31) {
    const p = h.p, last = c.price ?? p[p.length - 1];
    c.ch30 = last / p[p.length - 31] - 1;
    c.ch1y = p.length > 360 ? last / p[0] - 1 : null;
    c.spark = p.slice(-8);
    if (c.kind === 'coin' && M.isStable(p)) c.kind = 'stable';
  }
  c.spark ||= [];
  return c;
}

async function loadSnapshot() {
  try {
    const [markets, history] = await Promise.all([getJSON('data/markets.json'), getJSON('data/history.json')]);
    state.snapshot = history;
    return markets;
  } catch { return null; }
}

async function loadMarkets(snapshotMarkets) {
  try {
    state.coins = await fetchMarkets();
    state.source = 'live';
    state.updated = new Date();
  } catch (err) {
    if (snapshotMarkets) {
      state.coins = snapshotMarkets.coins.map(c => ({ ...c }));
      state.source = 'snapshot';
      state.updated = new Date(snapshotMarkets.generated);
    } else if (!state.coins.length) {
      throw err;
    }
  }
  state.coins.forEach(enrich);
}

async function loadHistory(coin) {
  if (state.histories.has(coin.id)) return state.histories.get(coin.id);
  const h = state.snapshot?.coins[coin.id] || await fetchHistory(coin.symbol);
  if (h) state.histories.set(coin.id, h); // a failed fetch is not cached, so selecting the coin again retries
  return h;
}

// ---------------------------------------------------------------- status + KPIs

function renderStatus(error) {
  const el = $('status');
  if (error) { el.dataset.mode = 'error'; el.lastElementChild.textContent = 'Data unavailable'; return; }
  el.dataset.mode = state.source;
  const when = state.updated;
  el.lastElementChild.textContent = state.source === 'live'
    ? `Live · updated ${when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
    : `Snapshot · ${when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
  el.title = state.source === 'live' ? 'Prices loaded live from CoinPaprika' : 'The live feed is unavailable, so this shows the latest daily snapshot';
}

function renderKpis() {
  if (!$('kCap')) return;
  const cs = state.hideStable ? state.coins.filter(c => c.kind === 'coin') : state.coins;
  const scope = state.hideStable ? `the ${cs.length} coins` : 'top 30';
  const labels = document.querySelectorAll('.kpis .label');
  labels[0].textContent = state.hideStable ? `Market value, ${cs.length} coins` : 'Top 30 market value';
  labels[2].textContent = `Bitcoin's share of ${scope}`;
  const cap = cs.reduce((s, c) => s + (c.cap || 0), 0);
  const vol = cs.reduce((s, c) => s + (c.vol || 0), 0);
  const btc = cs.find(c => c.id === BTC);
  const up = cs.filter(c => c.ch24 > 0).length, down = cs.filter(c => c.ch24 < 0).length;
  const capPrev = cs.reduce((s, c) => s + (c.cap && c.ch24 != null ? c.cap / (1 + c.ch24) : c.cap || 0), 0);
  $('kCap').textContent = big(cap);
  $('kCapSub').innerHTML = `<span class="${cls(cap / capPrev - 1)}">${pct(cap / capPrev - 1)}</span> in 24h`;
  $('kVol').textContent = big(vol);
  $('kVolSub').textContent = `${(vol / cap * 100).toFixed(1)}% of market value traded`;
  $('kBtc').textContent = btc ? pctPlain(btc.cap / cap) : '–';
  $('kBtcSub').textContent = btc ? `Bitcoin ${usd(btc.price, { digits: 0 })}` : '';
  $('kBreadth').innerHTML = `<span class="up">${up}</span> / <span class="down">${down}</span>`;
  $('kBreadthSub').textContent = state.hideStable
    ? 'stablecoins and wrapped tokens left out'
    : `${cs.filter(c => c.kind === 'stable').length} stablecoins, ${cs.filter(c => c.kind === 'wrapped').length} wrapped tokens`;
}

// ---------------------------------------------------------------- table

function sparkSvg(values, up) {
  if (values.length < 2) return '';
  const w = 72, h = 26, min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const step = w / (values.length - 1);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(h - 2 - (v - min) / span * (h - 4)).toFixed(1)}`).join('');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--${up ? 'up' : 'down'})" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
}

function renderTable() {
  if (!$('rows')) { renderPicker(); return; }
  const { key, dir } = state.sort;
  const q = state.query.trim().toLowerCase();
  const rows = state.coins
    .filter(c => !state.hideStable || c.kind === 'coin')
    .filter(c => !q || c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q))
    .sort((a, b) => {
      const x = a[key], y = b[key];
      if (typeof x === 'string') return x.localeCompare(y) * dir;
      return ((x ?? -Infinity) - (y ?? -Infinity)) * dir;
    });
  const tag = c => c.kind === 'stable' ? '<span class="tag">Stable</span>'
    : c.kind === 'wrapped' ? `<span class="tag" title="Tracks the price of ${esc(c.tracks)}">Wrapped</span>` : '';
  $('rows').innerHTML = rows.map(c => `
    <tr tabindex="0" data-id="${esc(c.id)}" aria-selected="${c.id === state.selected}">
      <td class="num muted">${c.rank ?? ''}</td>
      <td><span class="coin"><img src="${esc(c.image)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span class="coin-text"><span class="coin-name" title="${esc(c.name)}">${esc(c.name)}</span><span class="coin-sub">${esc(c.symbol)}${tag(c)}</span></span></span></td>
      <td class="num price">${usd(c.price)}</td>
      <td class="num"><span class="pill ${cls(c.ch24)}">${pct(c.ch24)}</span></td>
      <td class="num c-7d ${cls(c.ch7)}">${pct(c.ch7)}</td>
      <td class="num c-30d ${cls(c.ch30)}">${pct(c.ch30)}</td>
      <td class="num c-cap">${big(c.cap)}</td>
      <td class="num c-peak muted">${c.kind === 'stable' ? '–' : pctPlain(c.ath, 0)}</td>
      <td class="num c-spark">${sparkSvg(c.spark, (c.ch7 ?? 0) >= 0)}</td>
    </tr>`).join('') || `<tr><td colspan="9" class="muted">No coins match “${esc(state.query)}”.</td></tr>`;
  document.querySelectorAll('th[data-k]').forEach(th => {
    th.setAttribute('aria-sort', th.dataset.k === key ? (dir > 0 ? 'ascending' : 'descending') : 'none');
  });
}

function skeleton() {
  if (!$('rows')) return;
  $('rows').innerHTML = Array.from({ length: 10 }, () =>
    `<tr class="skeleton">${'<td><span></span></td>'.repeat(9)}</tr>`).join('');
}

// ---------------------------------------------------------------- detail

let priceChart, scatterChart;
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const hasCharts = () => typeof Chart !== 'undefined';

// The page must still show prices, the table and the correlation grid if the
// chart library fails to load, so every chart call checks for it first.
const NO_CHARTS = 'The chart library could not be loaded, so this chart is unavailable. Everything else on the page still works.';

function chartDefaults() {
  if (!hasCharts()) return;
  Chart.defaults.font.family = css('--sans');
  Chart.defaults.color = css('--muted');
  Chart.defaults.borderColor = css('--line');
}

async function renderDetail() {
  if (!$('detail')) return;
  const c = state.coins.find(x => x.id === state.selected) || state.coins[0];
  if (!c) return;
  state.selected = c.id;
  $('dLogo').src = c.image; $('dName').textContent = c.name; $('dSym').textContent = `${c.symbol} · rank ${c.rank}`;
  $('dPrice').textContent = usd(c.price);
  $('dChange').innerHTML = `<span class="${cls(c.ch24)}">${pct(c.ch24, 2)}</span> <span class="muted small">24h</span>`;
  document.querySelectorAll('.ranges button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.d === state.range));
  $('chartNote').textContent = 'Loading history…';

  const btcCoin = state.coins.find(x => x.id === BTC) || { id: BTC, symbol: 'BTC' };
  const [h, btc] = await Promise.all([loadHistory(c), loadHistory(btcCoin)]);
  if (c.id !== state.selected) return; // the user moved on while this loaded
  if (!h) {
    $('chartNote').textContent = c.kind === 'wrapped'
      ? `No exchange lists this token directly. It tracks the price of ${c.tracks}.`
      : 'None of the free exchange feeds (Kraken, Coinbase, Binance.US) list this coin, so there is no daily history to chart.';
    $('stats').innerHTML = [['Market value', big(c.cap)], ['24h volume', big(c.vol)], ['Below all-time high', pctPlain(c.ath, 0)], ['7-day change', pct(c.ch7)]]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    priceChart?.destroy(); priceChart = null;
    return;
  }
  if (c.ch30 == null) { enrich(c); renderTable(); }

  const s = M.lastDays(h, state.range);
  const year = M.lastDays(h, 365);
  const dd = M.maxDrawdown(s.p);
  const vs = c.id === BTC || !btc ? null : M.versus(year, M.lastDays(btc, 365));
  const stats = [
    [`Return, ${state.range === 365 ? '1 year' : state.range + ' days'}`, pct(M.totalReturn(s.p)), cls(M.totalReturn(s.p))],
    ['Annualised volatility', c.kind === 'stable' ? '–' : pctPlain(M.annualisedVol(s.p), 0)],
    ['Max drawdown', pctPlain(dd.drawdown, 0), dd.drawdown < 0 ? 'down' : ''],
    ['Below all-time high', c.kind === 'stable' ? '–' : pctPlain(c.ath, 0)],
    ['Beta to Bitcoin, 1y', vs ? num(vs.beta) : c.id === BTC ? 'benchmark' : '–'],
    ['Correlation with Bitcoin, 1y', vs ? num(vs.correlation) : c.id === BTC ? 'benchmark' : '–'],
    ['1-day VaR, 95%', c.kind === 'coin' ? pctPlain(-M.valueAtRisk(M.simpleReturns(year.p)), 1) : '–', 'down'],
    ['Expected shortfall, 95%', c.kind === 'coin' ? pctPlain(-M.expectedShortfall(M.simpleReturns(year.p)), 1) : '–', 'down'],
    ['Sharpe ratio, 1y', c.kind === 'coin' ? num(M.sharpe(M.simpleReturns(year.p))) : '–'],
    ['Sortino ratio, 1y', c.kind === 'coin' ? num(M.sortino(M.simpleReturns(year.p))) : '–'],
    ['Market value', big(c.cap)],
    ['24h volume', big(c.vol)],
  ];
  $('stats').innerHTML = stats.map(([k, v, k2]) => `<div><dt>${k}</dt><dd class="${k2 || ''}">${v}</dd></div>`).join('');
  $('chartNote').textContent = dd.drawdown < 0
    ? `Largest fall in this period: ${pctPlain(dd.drawdown, 0)}, from ${dateLabel(s.t[dd.peakIndex])} to ${dateLabel(s.t[dd.troughIndex])}.`
    : 'No fall from a previous high in this period.';

  const up = M.totalReturn(s.p) >= 0;
  const colour = css(up ? '--up' : '--down');
  const data = {
    labels: s.t,
    datasets: [
      { type: 'line', label: 'Price', data: s.p, borderColor: colour, borderWidth: 2, pointRadius: 0, tension: 0.15, yAxisID: 'y',
        fill: { target: 'origin', above: colour + '14' } },
      { type: 'bar', label: 'Volume', data: s.v, backgroundColor: css('--line'), yAxisID: 'y1', barPercentage: 1, categoryPercentage: 1 },
    ],
  };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: {
        title: items => dateLabel(items[0].label),
        label: item => item.dataset.label === 'Price' ? `Price ${usd(item.raw)}` : `Volume ${big(item.raw)}`,
      } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 4 : 6, maxRotation: 0, callback(v) { return new Date(this.getLabelForValue(v) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: state.range > 90 ? 'numeric' : undefined, day: state.range > 90 ? undefined : 'numeric', timeZone: 'UTC' }); } } },
      y: { position: 'right', grace: '5%', ticks: { maxTicksLimit: 5, callback: v => usd(v) } },
      y1: { display: false, max: Math.max(...s.v) * 4, beginAtZero: true },
    },
  };
  if (!hasCharts()) { $('chartNote').textContent = NO_CHARTS; return; }
  if (priceChart) { priceChart.data = data; priceChart.options = options; priceChart.update(); }
  else priceChart = new Chart($('priceChart'), { data, options });
  renderVol(c, s);
}

let volChart;
function renderVol(c, s) {
  const full = M.lastDays(state.histories.get(c.id) || s, s.t.length + 30);
  const vols = M.rollingVol(full.p, 30).slice(-s.t.length);
  const values = vols.map(v => (v == null || c.kind !== 'coin' ? null : v * 100));
  const valid = values.filter(v => v != null);
  $('volNote').textContent = valid.length
    ? `Now ${valid[valid.length - 1].toFixed(0)}%, range ${Math.min(...valid).toFixed(0)}% to ${Math.max(...valid).toFixed(0)}% over this period. Each point is the volatility of the previous 30 daily returns, scaled to a year.`
    : 'Not shown for stablecoins and wrapped tokens.';
  const data = { labels: s.t, datasets: [{ data: values, borderColor: css('--accent'), borderWidth: 1.75, pointRadius: 0, tension: 0, spanGaps: false }] };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false }, tooltip: { callbacks: { title: i => dateLabel(i[0].label), label: i => `Volatility ${i.raw?.toFixed(0)}%` } } },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 4 : 6, maxRotation: 0, callback(v) { return new Date(this.getLabelForValue(v) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }); } } },
      y: { position: 'right', beginAtZero: true, ticks: { maxTicksLimit: 4, callback: v => v + '%' } },
    },
  };
  if (!hasCharts()) return;
  if (volChart) { volChart.data = data; volChart.options = options; volChart.update(); }
  else volChart = new Chart($('volChart'), { type: 'line', data, options });
}

function select(id) {
  if (!$('detail')) { location.href = 'coin.html#' + id; return; }
  state.selected = id;
  if ($('coinPick')) $('coinPick').value = id;
  window.history.replaceState(null, '', '#' + id);
  document.querySelectorAll('#rows tr').forEach(tr => tr.setAttribute('aria-selected', tr.dataset.id === id));
  $('detail').classList.remove('detail-enter');
  void $('detail').offsetWidth;
  $('detail').classList.add('detail-enter');
  renderDetail();
  const r = $('detail').getBoundingClientRect();
  if (r.top > window.innerHeight * 0.6 || r.bottom < 80) $('detail').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}

function renderPicker() {
  const el = $('coinPick');
  if (!el) return;
  const keep = state.selected;
  el.innerHTML = state.coins.map(c => `<option value="${esc(c.id)}">${c.rank}. ${esc(c.name)} (${esc(c.symbol)})</option>`).join('');
  el.value = keep;
}

// ---------------------------------------------------------------- risk views (need the daily snapshot)

function riskCoins() {
  const snap = state.snapshot?.coins;
  if (!snap) return [];
  return state.coins.filter(c => snap[c.id] && c.kind === 'coin' && snap[c.id].p.length >= 360).map(c => ({ ...c, h: snap[c.id] }));
}

function renderScatter() {
  if (!$('scatter')) return;
  const coins = riskCoins();
  if (coins.length < 3) {
    $('scatterEmpty').hidden = false;
    $('scatterEmpty').textContent = 'This chart appears once the first daily snapshot has been saved.';
    return;
  }
  $('scatterEmpty').hidden = true;
  const pts = coins.map(c => ({ x: M.annualisedVol(c.h.p) * 100, y: 100 * (1 + M.totalReturn(c.h.p)), ret: M.totalReturn(c.h.p), label: c.symbol, name: c.name, cap: c.cap, rank: c.rank }));
  const maxCap = Math.max(...pts.map(p => p.cap));
  const ys = pts.map(p => p.y);
  const yMin = Math.min(...ys) / 1.35, yMax = Math.max(...ys) * 1.35; // headroom for the dots and their labels
  const labels = {
    id: 'labels',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save(); ctx.font = `500 11px ${css('--sans')}`; ctx.fillStyle = css('--ink'); ctx.textAlign = 'center';
      const roomy = chart.width >= 600;
      chart.getDatasetMeta(0).data.forEach((el, i) => { if (roomy || pts[i].rank <= 8) ctx.fillText(pts[i].label, el.x, el.y - el.options.radius - 4); });
      ctx.restore();
    },
  };
  if (!hasCharts()) { $('scatterEmpty').textContent = NO_CHARTS; $('scatterEmpty').hidden = false; return; }
  scatterChart?.destroy();
  scatterChart = new Chart($('scatter'), {
    type: 'scatter',
    data: { datasets: [{ data: pts, pointRadius: pts.map(p => 4 + 10 * Math.sqrt(p.cap / maxCap)), backgroundColor: pts.map(p => (p.ret >= 0 ? css('--up') : css('--down')) + 'aa'), borderWidth: 0 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: i => `${i.raw.name}: ${pct(i.raw.ret, 0)} return, ${i.raw.x.toFixed(0)}% volatility` } } },
      scales: {
        x: { title: { display: true, text: 'Annualised volatility (%)' }, beginAtZero: true },
        y: {
          type: 'logarithmic',
          min: yMin, max: yMax,
          title: { display: true, text: 'What $100 a year ago is worth now (log scale)' },
          afterBuildTicks: axis => {
            const nice = [10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
            axis.ticks = nice.filter(v => v >= axis.min && v <= axis.max).map(value => ({ value }));
          },
          ticks: { callback: v => '$' + v.toLocaleString('en-US') },
          grid: { color: c => c.tick.value === 100 ? css('--muted') : css('--line') },
        },
      },
      onClick: (_, els) => { if (els[0]) select(coins[els[0].index].id); },
    },
    plugins: [labels],
  });
}

function heatColour(r) {
  // Slate for positive, sand for negative; signed numbers carry direction too.
  const intensity = Math.min(1, Math.abs(r));
  const dark = false;
  const base = dark ? [44, 44, 46] : [245, 245, 247];
  const endpoint = dark ? (r >= 0 ? [36, 138, 61] : [10, 96, 200]) : (r >= 0 ? [30, 41, 59] : [168, 131, 74]);
  const channels = endpoint.map((c, i) => Math.round(base[i] + (c - base[i]) * intensity));
  const linear = channels.map(c => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return { background: `rgb(${channels.join(',')})`, text: luminance < 0.179 ? '#fff' : '#111' };
}

function renderHeat() {
  if (!$('heat')) return;
  const coins = riskCoins().sort((a, b) => a.rank - b.rank).slice(0, 10);
  if (coins.length < 3) {
    $('heatEmpty').hidden = false;
    $('heatEmpty').textContent = 'This chart appears once the first daily snapshot has been saved.';
    $('heat').innerHTML = '';
    return;
  }
  $('heatEmpty').hidden = true;
  const head = `<tr><th></th>${coins.map(c => `<th scope="col">${esc(c.symbol)}</th>`).join('')}</tr>`;
  const body = coins.map(a => `<tr><th scope="row">${esc(a.symbol)}</th>${coins.map(b => {
    const r = a.id === b.id ? 1 : M.versus(a.h, b.h).correlation;
    const heat = heatColour(r);
    return `<td style="background:${heat.background};color:${heat.text}" title="${esc(a.name)} and ${esc(b.name)}: ${num(r)}">${num(r)}</td>`;
  }).join('')}</tr>`).join('');
  $('heat').innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
}

// ---------------------------------------------------------------- risk table

const RISK_COLS = [
  ['symbol', 'Coin'], ['ret', '1y return'], ['vol', 'Volatility'], ['dd', 'Max drawdown'],
  ['var', '1-day VaR 95%'], ['es', 'Exp. shortfall 95%'], ['sharpe', 'Sharpe'], ['sortino', 'Sortino'], ['beta', 'Beta to BTC'],
];
const riskSort = { key: 'sharpe', dir: -1 };
function riskRows() {
  const btc = state.snapshot?.coins[BTC];
  return riskCoins().map(c => {
    const r = M.simpleReturns(c.h.p);
    return {
      id: c.id, symbol: c.symbol, name: c.name, image: c.image,
      ret: M.totalReturn(c.h.p), vol: M.annualisedVol(c.h.p), dd: M.maxDrawdown(c.h.p).drawdown,
      var: M.valueAtRisk(r), es: M.expectedShortfall(r), sharpe: M.sharpe(r), sortino: M.sortino(r),
      beta: c.id === BTC || !btc ? (c.id === BTC ? 1 : NaN) : M.versus(c.h, btc).beta,
    };
  });
}
function renderRiskTable() {
  if (!$('riskTable')) return;
  const rows = riskRows();
  if (rows.length < 3) { $('riskEmpty').hidden = false; $('riskEmpty').textContent = 'This table appears once the first daily snapshot has been saved.'; $('riskTable').innerHTML = ''; return; }
  $('riskEmpty').hidden = true;
  const { key, dir } = riskSort;
  rows.sort((a, b) => (typeof a[key] === 'string' ? a[key].localeCompare(b[key]) : ((isFinite(a[key]) ? a[key] : -Infinity) - (isFinite(b[key]) ? b[key] : -Infinity))) * dir);
  const head = `<thead><tr>${RISK_COLS.map(([k, l]) => `<th data-rk="${k}" class="${k === 'symbol' ? '' : 'num'}" tabindex="0" aria-sort="${k === key ? (dir > 0 ? 'ascending' : 'descending') : 'none'}">${l}</th>`).join('')}</tr></thead>`;
  const body = rows.map(r => `<tr tabindex="0" data-id="${esc(r.id)}">
    <td><span class="coin"><img src="${esc(r.image || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span class="coin-text"><span class="coin-name">${esc(r.name)}</span><span class="coin-sub">${esc(r.symbol)}</span></span></span></td>
    <td class="num ${cls(r.ret)}">${pct(r.ret, 0)}</td>
    <td class="num">${pctPlain(r.vol, 0)}</td>
    <td class="num down">${pctPlain(r.dd, 0)}</td>
    <td class="num">${pctPlain(-r.var, 1)}</td>
    <td class="num">${pctPlain(-r.es, 1)}</td>
    <td class="num ${cls(r.sharpe)}">${num(r.sharpe)}</td>
    <td class="num ${cls(r.sortino)}">${num(r.sortino)}</td>
    <td class="num">${num(r.beta)}</td></tr>`).join('');
  $('riskTable').innerHTML = head + `<tbody>${body}</tbody>`;
  $('riskTable').querySelectorAll('th[data-rk]').forEach(th => {
    const go = () => { const k = th.dataset.rk; Object.assign(riskSort, riskSort.key === k ? { dir: -riskSort.dir } : { key: k, dir: k === 'symbol' ? 1 : -1 }); renderRiskTable(); };
    th.addEventListener('click', go); th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
  $('riskTable').querySelectorAll('tbody tr').forEach(tr => {
    tr.addEventListener('click', () => select(tr.dataset.id));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter') select(tr.dataset.id); });
  });
}

// ---------------------------------------------------------------- portfolio builder

const pf = { weights: new Map(), chart: null };
function pfPreset(name) {
  if (!$('pfWeights')) return;
  const coins = riskCoins().sort((a, b) => a.rank - b.rank);
  const top = coins.slice(0, 10);
  pf.weights = new Map();
  if (name === 'btc') pf.weights.set(BTC, 100);
  else if (name === '6040') { pf.weights.set(BTC, 60); pf.weights.set('eth-ethereum', 40); }
  else if (name === 'equal') top.forEach(c => pf.weights.set(c.id, +(100 / top.length).toFixed(1)));
  else if (name === 'cap') { const cap = top.reduce((s, c) => s + c.cap, 0); top.forEach(c => pf.weights.set(c.id, +(100 * c.cap / cap).toFixed(1))); }
  document.querySelectorAll('.presets button').forEach(b => b.setAttribute('aria-pressed', b.dataset.preset === name));
  renderPfWeights(); renderPortfolio();
}
function renderPfWeights() {
  const coins = riskCoins().sort((a, b) => a.rank - b.rank);
  $('pfWeights').innerHTML = `<thead><tr><th>Coin</th><th class="num">Weight %</th><th class="num">1y return</th><th class="num">Volatility</th></tr></thead><tbody>` +
    coins.map(c => `<tr><td><span class="coin"><img src="${esc(c.image || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span class="coin-text"><span class="coin-name">${esc(c.name)}</span><span class="coin-sub">${esc(c.symbol)}</span></span></span></td>
      <td class="num"><input type="number" min="0" max="100" step="1" inputmode="decimal" aria-label="Weight for ${esc(c.name)}" data-w="${esc(c.id)}" value="${pf.weights.get(c.id) ?? ''}" placeholder="0"></td>
      <td class="num ${cls(M.totalReturn(c.h.p))}">${pct(M.totalReturn(c.h.p), 0)}</td><td class="num">${pctPlain(M.annualisedVol(c.h.p), 0)}</td></tr>`).join('') + '</tbody>';
  $('pfWeights').querySelectorAll('input[data-w]').forEach(inp => inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    if (v > 0) pf.weights.set(inp.dataset.w, v); else pf.weights.delete(inp.dataset.w);
    document.querySelectorAll('.presets button').forEach(b => b.setAttribute('aria-pressed', 'false'));
    renderPortfolio();
  }));
}
function renderPortfolio() {
  const coins = riskCoins();
  const picked = coins.filter(c => pf.weights.get(c.id) > 0);
  const total = picked.reduce((s, c) => s + pf.weights.get(c.id), 0);
  $('pfTotal').innerHTML = picked.length
    ? `Weights add up to <b>${total.toFixed(1)}%</b>${Math.abs(total - 100) > 0.05 ? ' and are scaled to 100% for the results.' : '.'}`
    : 'Enter a weight for at least one coin, or pick a preset.';
  if (!picked.length) { $('pfStats').innerHTML = ''; $('pfNote').textContent = ''; pf.chart?.destroy(); pf.chart = null; return; }
  const amount = Math.max(0, parseFloat($('pfAmount').value) || 0);
  const rf = (parseFloat($('pfRf').value) || 0) / 100;
  const port = M.portfolio(picked.map(c => c.h), picked.map(c => pf.weights.get(c.id)));
  const btc = coins.find(c => c.id === BTC);
  const bench = btc ? M.portfolio([btc.h], [1]) : null;
  const r = port.returns;
  if (r.length < 30) { $('pfStats').innerHTML = ''; $('pfNote').textContent = 'Not enough shared history for these coins.'; return; }
  const vol = M.stdev(r) * Math.sqrt(365);
  const w = picked.map(c => pf.weights.get(c.id) / total);
  const avgVol = picked.reduce((s, c, i) => s + w[i] * M.stdev(M.simpleReturns(M.alignMany(picked.map(x => x.h)).prices[i])) * Math.sqrt(365), 0);
  const end = port.value[port.value.length - 1];
  const dd = M.maxDrawdown(port.value).drawdown;
  const VaR = M.valueAtRisk(r), ES = M.expectedShortfall(r);
  const money = x => usd(x, { digits: 0 });
  const stats = [
    ['Value now', money(amount * end), cls(end - 1)],
    ['1-year return', pct(end - 1, 1), cls(end - 1)],
    ['Annualised volatility', pctPlain(vol, 0)],
    ['Max drawdown', pctPlain(dd, 0), 'down'],
    ['1-day VaR, 95%', `${money(amount * VaR)} (${pctPlain(VaR, 1)})`, 'down'],
    ['Expected shortfall, 95%', `${money(amount * ES)} (${pctPlain(ES, 1)})`, 'down'],
    ['Sharpe ratio', num(M.sharpe(r, rf))],
    ['Sortino ratio', num(M.sortino(r, rf))],
  ];
  $('pfStats').innerHTML = stats.map(([k, v, k2]) => `<div><dt>${k}</dt><dd class="${k2 || ''}">${v}</dd></div>`).join('');
  const benefit = avgVol - vol;
  const days = r.length;
  $('pfNote').textContent = picked.length > 1
    ? `Over ${days} days, this mix swung ${pctPlain(vol, 0)} a year, against ${pctPlain(avgVol, 0)} for the weighted average of the coins on their own. Holding them together cut volatility by ${(benefit * 100).toFixed(1)} percentage points${benefit < 0.03 ? ', a small gain because these coins tend to move together' : ''}. On 1 day in 20 you would have lost more than ${money(amount * VaR)}; on those days the average loss was ${money(amount * ES)}.`
    : `A single coin has no diversification. On 1 day in 20 you would have lost more than ${money(amount * VaR)} of ${money(amount)}; on those days the average loss was ${money(amount * ES)}.`;
  if (!hasCharts()) return;
  const map = bench ? new Map(bench.t.map((t, i) => [t, bench.value[i] / bench.value[bench.t.indexOf(port.t[0])]])) : new Map();
  const data = { labels: port.t, datasets: [
    { label: 'Portfolio', data: port.value.map(v => v * amount), borderColor: css('--accent'), borderWidth: 2.25, pointRadius: 0, tension: 0 },
    ...(bench && !(picked.length === 1 && picked[0].id === BTC) ? [{ label: 'Bitcoin only', data: port.t.map(t => (map.get(t) ?? null) * amount), borderColor: css('--grey'), borderWidth: 1.5, borderDash: [5, 3], pointRadius: 0, tension: 0 }] : []),
  ] };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: true, position: 'top', align: 'start', labels: { boxWidth: 14, boxHeight: 2 } }, tooltip: { callbacks: { title: i => dateLabel(i[0].label), label: i => `${i.dataset.label}: ${money(i.raw)}` } } },
    scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 4 : 6, maxRotation: 0, callback(v) { return new Date(this.getLabelForValue(v) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }); } } },
      y: { position: 'right', ticks: { maxTicksLimit: 5, callback: v => money(v) } } },
  };
  if (pf.chart) { pf.chart.data = data; pf.chart.options = options; pf.chart.update(); }
  else pf.chart = new Chart($('pfChart'), { type: 'line', data, options });
}

// ---------------------------------------------------------------- wiring

function wire() {
  $('rows')?.addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) select(tr.dataset.id); });
  $('rows')?.addEventListener('keydown', e => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(tr.dataset.id); }
    if (e.key === 'ArrowDown') { e.preventDefault(); tr.nextElementSibling?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); tr.previousElementSibling?.focus(); }
  });
  document.querySelectorAll('th[data-k]').forEach(th => { th.tabIndex = 0; th.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); th.click(); } }); th.addEventListener('click', () => {
    const k = th.dataset.k;
    state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: k === 'rank' || k === 'name' ? 1 : -1 };
    renderTable();
  }); });
  $('q')?.addEventListener('input', e => { state.query = e.target.value; renderTable(); });
  $('hideStable')?.addEventListener('change', e => { state.hideStable = e.target.checked; renderKpis(); renderTable(); });
  document.querySelectorAll('.ranges button').forEach(b => b.addEventListener('click', () => { state.range = +b.dataset.d; renderDetail(); }));
  window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id && id !== state.selected) select(id); });
  document.querySelectorAll('.presets button').forEach(b => b.addEventListener('click', () => pfPreset(b.dataset.preset)));
  ['pfAmount', 'pfRf'].forEach(id => $(id)?.addEventListener('input', renderPortfolio));
  $('coinPick')?.addEventListener('change', e => select(e.target.value));
}

async function refresh() {
  const snapMarkets = state.snapshot ? null : await loadSnapshot();
  await loadMarkets(snapMarkets);
  renderStatus(); renderKpis(); renderTable();
  const c = state.coins.find(x => x.id === state.selected);
  if (c && $('dPrice')) $('dPrice').textContent = usd(c.price);
}

async function start() {
  chartDefaults();
  wire();
  skeleton();
  try {
    const snapMarkets = await loadSnapshot();
    await loadMarkets(snapMarkets);
  } catch {
    renderStatus(true);
    if ($('rows')) $('rows').innerHTML = '<tr><td colspan="9">Prices could not be loaded. The free data API may be busy; try again in a minute.</td></tr>';
    return;
  }
  renderStatus(); renderKpis(); renderTable(); renderPicker();
  renderDetail(); renderScatter(); renderHeat(); renderRiskTable(); pfPreset('6040');
  setInterval(() => { if (!document.hidden) refresh().catch(() => {}); }, REFRESH_MS);
}

start();
