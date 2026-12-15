import {drawAllocation} from './sketch.js?v=26';
import './motion.js?v=26';
import './usage.js?v=26';
import {closedSeries} from './research.js?v=26';
import {marketView, riskView, miningView} from './lab.js?v=26';
import * as M from './metrics.js?v=27';
import { assetKind, fetchMarkets, fetchHistory, fetchShortHistory, week } from './sources.js?v=27';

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

function enrich(c) {
  // Old snapshots inferred kind from price. Reclassify before any risk filter.
  c.kind = assetKind(c.id);
  const h = state.snapshot?.coins[c.id] || state.histories.get(c.id);
  if (h && h.p.length >= 31) {
    const p = h.p, last = p.at(-1);
    c.ch30 = last / p[p.length - 31] - 1;
    c.ch1y = p.length > 360 ? last / p[0] - 1 : null;
  }
  c.week = week(h) || week(state.histories.get(c.id));
  if (c.week) c.ch7=c.week.p[7]/c.week.p[0]-1;
  return c;
}

async function loadSnapshot() {
  try {
    const [markets, history] = await Promise.all([getJSON('data/markets.json'), getJSON('data/history.json')]);
    for (const [key,raw] of Object.entries(history.coins)) {
      const clean=closedSeries(raw,history.generated);
      if (clean.p.length>1) history.coins[key]=clean;
      else delete history.coins[key];
    }
    state.snapshot = history;
    return markets;
  } catch { return null; }
}

async function loadMarkets(snapshotMarkets) {
  try {
    state.coins = await fetchMarkets({timeout:5000});
    state.source = 'live';
    state.updated = new Date();
  } catch (err) {
    if (snapshotMarkets) {
      state.coins = snapshotMarkets.coins.map(c => ({ ...c }));
      state.source = 'snapshot';
      state.updated = new Date(snapshotMarkets.generated);
    } else if (state.coins.length) {
      if(state.source!=='snapshot')state.source = 'stale';
    } else {
      throw err;
    }
  }
  state.coins.forEach(enrich);
}

async function loadHistory(coin) {
  if (state.histories.has(coin.id)) return state.histories.get(coin.id);
  let h = state.snapshot?.coins[coin.id];
  if (!h && coin.kind!=='wrapped') {
    const raw = await fetchHistory(coin.symbol,{timeout:3500});
    if (raw) h=closedSeries(raw,new Date());
    if (h && h.p.length<2) h=null;
  }
  if (!h) {
    try {
      const raw=await fetchShortHistory(coin.id,{timeout:4500});
      if(raw)h=closedSeries(raw,new Date());
    }catch { return null; }
  }
  if(h && h.p.length<2)return null;
  if (h) state.histories.set(coin.id, h); // a failed fetch is not cached, so selecting the coin again retries
  return h;
}

// ---------------------------------------------------------------- status + KPIs

function renderStatus(error) {
  const el = $('status');
  if (error) { el.dataset.mode = 'error'; el.lastElementChild.textContent = 'Data unavailable'; return; }
  el.dataset.mode = state.source;
  const when = state.updated;
  if(state.source==='stale'){
    el.lastElementChild.textContent='Refresh failed · last quote '+when.toLocaleTimeString('en-US');
    el.title='Showing earlier quotes. Refresh will retry.';
    return;
  }
  el.lastElementChild.textContent = state.source === 'live'
    ? `Live · updated ${when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
    : `Snapshot · ${when.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  el.title = state.source === 'live' ? 'Prices loaded live from CoinPaprika' : 'Saved quotes. Risk estimates use completed daily candles.';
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
  $('kCapSub').innerHTML = `<span class="${cls(cap / capPrev - 1)}">${pct(cap / capPrev - 1)}</span> estimated in 24h`;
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

const pendingWeeks=new Set();
async function fillWeeks(){
  if(!$('rows'))return;
  const missing=state.coins.filter(c=>!c.week&&!pendingWeeks.has(c.id));
  for(const coin of missing){
    pendingWeeks.add(coin.id);
    try{
      const raw=await fetchShortHistory(coin.id,{timeout:4500});
      const series=raw && closedSeries(raw,new Date());
      if(week(series)){
        state.histories.set(coin.id,series);
        const current=state.coins.find(c=>c.id===coin.id);
        if(current)enrich(current);
      }
    }catch { /* The next scheduled refresh can retry a rate-limited request. */ }
    finally{ pendingWeeks.delete(coin.id); }
  }
  if(missing.length)renderTable();
}

function sparkSvg(c) {
  const series=c.week;
  if(!series)return '<span class="week-empty" title="Eight consecutive daily observations are required">No history</span>';
  const values=series.p, change=values[7]/values[0]-1;
  const w=72, h=26, min=Math.min(...values), max=Math.max(...values);
  const d=values.map((v,i)=>{
    const y=max===min?h/2:h-2-(v-min)/(max-min)*(h-4);
    return (i?'L':'M')+(i*w/7).toFixed(1)+','+y.toFixed(1);
  }).join('');
  const desc=esc(c.symbol+' · '+series.start+' to '+series.end+' · '+pct(change,2)+' · '+(series.source||'Daily history'));
  const stroke=cls(change)||'muted';
  return '<svg class="spark" width="72" height="26" viewBox="0 0 72 26" role="img" aria-label="'+desc+'"><title>'+desc+'</title><path d="'+d+'" fill="none" stroke="var(--'+stroke+')" stroke-width="1.7" stroke-linejoin="round"/></svg>';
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
  if($('weeklyNote')){
    const available=rows.filter(c=>c.week);
    const endDates=Array.from(new Set(available.map(c=>c.week.end)));
    $('weeklyNote').textContent=rows.length?available.length+' of '+rows.length+' seven-day charts'+(endDates.length===1?' through '+endDates[0]+' UTC.':'.'):'';
  }
  $('rows').innerHTML = rows.map(c => `
    <tr tabindex="0" data-id="${esc(c.id)}" aria-selected="${c.id === state.selected}">
      <td class="num muted">${c.rank ?? ''}</td>
      <td><span class="coin"><img src="${esc(c.image)}" alt="" loading="lazy" onerror="this.hidden=true"><span class="coin-text"><span class="coin-name" title="${esc(c.name)}">${esc(c.name)}</span><span class="coin-sub">${esc(c.symbol)}${tag(c)}</span></span></span></td>
      <td class="num price">${usd(c.price)}</td>
      <td class="num"><span class="pill ${cls(c.ch24)}">${pct(c.ch24)}</span></td>
      <td class="num c-7d ${cls(c.ch7)}">${pct(c.ch7)}</td>
      <td class="num c-30d ${cls(c.ch30)}">${pct(c.ch30)}</td>
      <td class="num c-cap">${big(c.cap)}</td>
      <td class="num c-peak muted">${c.kind === 'stable' ? '–' : pctPlain(c.ath, 0)}</td>
      <td class="num c-spark">${sparkSvg(c)}</td>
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
  if($('coinPick')) $('coinPick').value=c.id;
  $('dLogo').hidden=false;
  $('dLogo').src = c.image; $('dName').textContent = c.name; $('dSym').textContent = `${c.symbol} · rank ${c.rank}`;
  $('dPrice').textContent = usd(c.price);
  $('dChange').innerHTML = `<span class="${cls(c.ch24)}">${pct(c.ch24, 2)}</span> <span class="muted small">24h</span>`;
  document.querySelectorAll('.ranges button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.d === state.range));
  $('chartNote').textContent = 'Loading history…';
  $('stats').replaceChildren();
  $('volNote').textContent='';
  priceChart?.destroy();priceChart=null;
  volChart?.destroy();volChart=null;

  const btcCoin = state.coins.find(x => x.id === BTC) || { id: BTC, symbol: 'BTC' };
  const stable = c.kind === 'stable';
  const quoteGap = ['Quote vs $1', pct(c.price > 0 ? c.price - 1 : null, 3)];
  const [h, btc] = await Promise.all([loadHistory(c), stable ? null : loadHistory(btcCoin)]);
  if (c.id !== state.selected) return; // the user moved on while this loaded
  if (!h) {
    $('chartNote').textContent = c.kind === 'wrapped'
      ? `Price history is unavailable for this token. It tracks ${c.tracks}.`
      : 'No daily history available from the saved snapshot or exchange feeds. Try again later.';
    $('stats').innerHTML = [['Market value', big(c.cap)], ['24h volume', big(c.vol)], stable ? quoteGap : ['Below all-time high', pctPlain(c.ath, 0)], ['7-day change', pct(c.ch7)]]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    priceChart?.destroy(); priceChart = null;
    return;
  }
  if (c.ch30 == null) { enrich(c); renderTable(); }

  const days=h.p.length-1;
  const selectedRange = [365,90,30,7].find(n=>n<=state.range && (n<=days || (n===365 && days>=359)));
  for(const btn of document.querySelectorAll('.ranges button')){
    const n=Number(btn.dataset.d);
    btn.disabled=n>days && !(n===365 && days>=359);
    btn.setAttribute('aria-pressed',String(n===selectedRange));
  }
  const s = M.lastDays(h,selectedRange || days);
  const year = M.lastDays(h, 365);
  const dd = M.maxDrawdown(s.p);
  const vs = c.id === BTC || !btc ? null : M.versus(year, M.lastDays(btc, 365));
  const peg = stable ? M.pegStats(s) : null;
  const stats = stable ? [
    quoteGap,
    ['Largest gap from $1', peg ? pctPlain(peg.worst, 3) : '–'],
    ['Closes outside ±1%', peg ? `${peg.outside} of ${s.p.length}` : '–'],
    ['Longest run outside ±1%', peg ? `${peg.longest} days` : '–'],
    ['Market value', big(c.cap)],
    ['24h volume', big(c.vol)],
  ] : [
    [`Return, ${s.p.length-1 + ' days'}`, pct(M.totalReturn(s.p)), cls(M.totalReturn(s.p))],
    ['Annualised volatility', pctPlain(M.annualisedVol(s.p), 0)],
    ['Max drawdown', pctPlain(dd.drawdown, 0), dd.drawdown < 0 ? 'down' : ''],
    ['Below all-time high', pctPlain(c.ath, 0)],
    ['Beta to Bitcoin', vs ? num(vs.beta) : c.id === BTC ? 'benchmark' : '–'],
    ['Correlation with Bitcoin', vs ? num(vs.correlation) : c.id === BTC ? 'benchmark' : '–'],
    ['1-day VaR, 95%', c.kind === 'coin' ? pctPlain(-M.valueAtRisk(M.simpleReturns(year.p)), 1) : '–', 'down'],
    ['Expected shortfall, 95%', c.kind === 'coin' ? pctPlain(-M.expectedShortfall(M.simpleReturns(year.p)), 1) : '–', 'down'],
    ['Sharpe ratio', c.kind === 'coin' ? num(M.sharpe(M.simpleReturns(year.p))) : '–'],
    ['Sortino ratio', c.kind === 'coin' ? num(M.sortino(M.simpleReturns(year.p))) : '–'],
    ['Market value', big(c.cap)],
    ['24h volume', big(c.vol)],
  ];
  $('stats').innerHTML = stats.map(([k, v, k2]) => `<div><dt>${k}</dt><dd class="${k2 || ''}">${v}</dd></div>`).join('');
  if (stable) {
    $('chartNote').textContent = peg
      ? 'Peg statistics use daily USD closes from ' + s.t[0] + ' to ' + s.t.at(-1) + ' UTC (' + s.source + '). Intraday moves are excluded.'
      : 'USD close statistics unavailable. This chart uses ' + (s.source === 'Binance.US' ? 'USDT quotes.' : 'an unverified quote currency.');
  } else {
    $('chartNote').textContent = dd.drawdown < 0
      ? `Largest fall in this period: ${pctPlain(dd.drawdown, 0)}, from ${dateLabel(s.t[dd.peakIndex])} to ${dateLabel(s.t[dd.troughIndex])}.`
      : 'No fall from a previous high in this period.';

    $('chartNote').textContent += ' '+s.t[0]+' to '+s.t.at(-1)+' UTC · '+(s.source || 'Saved data')+'. Risk sample '+(year.p.length-1)+' daily returns.';
  }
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
      x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 4 : 6, maxRotation: 0, callback(v) { return new Date(this.getLabelForValue(v) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: s.t.length > 91 ? 'numeric' : undefined, day: s.t.length > 91 ? undefined : 'numeric', timeZone: 'UTC' }); } } },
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
  const values = vols.map(v => v == null ? null : v * 100);
  const valid = values.filter(v => v != null);
  $('volNote').textContent = valid.length
    ? `Now ${valid[valid.length - 1].toFixed(0)}%, range ${Math.min(...valid).toFixed(0)}% to ${Math.max(...valid).toFixed(0)}% over this period. Each point is the volatility of the previous 30 daily returns, scaled to a year.`
    : 'A rolling estimate needs at least 30 daily returns.';
  const data = { labels: s.t, datasets: [{ data: values, borderColor: css('--accent'), borderWidth: 1.75, pointRadius: 0, tension: 0, spanGaps: false }] };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false }, tooltip: { callbacks: { title: i => dateLabel(i[0].label), label: i => `Volatility ${i.raw?.toFixed(0)}%` } } },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 4 : 6, maxRotation: 0, callback(v) { return new Date(this.getLabelForValue(v) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: s.t.length > 91 ? 'numeric' : undefined, day: s.t.length > 91 ? undefined : 'numeric', timeZone: 'UTC' }); } } },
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
  // Navy for positive, coral for negative; signed numbers carry direction too.
  const intensity = Math.min(1, Math.abs(r));
  const base = [249, 249, 247];
  const endpoint = r >= 0 ? [35, 73, 100] : [184, 53, 88];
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
    <td><span class="coin"><img src="${esc(r.image || '')}" alt="" loading="lazy" onerror="this.hidden=true"><span class="coin-text"><span class="coin-name">${esc(r.name)}</span><span class="coin-sub">${esc(r.symbol)}</span></span></span></td>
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

const bitcoinBase = () => ({weights:new Map([[BTC,100]]),cash:0});
const pf = { weights: new Map(), chart: null, base: bitcoinBase() };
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
  $('pfWeights').innerHTML = `<thead><tr><th>Coin</th><th class="num">Weight %</th><th class="num">Return</th><th class="num">Volatility</th></tr></thead><tbody>` +
    coins.map(c => `<tr><td><span class="coin"><img src="${esc(c.image || '')}" alt="" loading="lazy" onerror="this.hidden=true"><span class="coin-text"><span class="coin-name">${esc(c.name)}</span><span class="coin-sub">${esc(c.symbol)}</span></span></span></td>
      <td class="num"><input type="number" min="0" max="100" step="any" inputmode="decimal" aria-label="Weight for ${esc(c.name)}" data-w="${esc(c.id)}" value="${pf.weights.get(c.id) ?? ''}" placeholder="0"></td>
      <td class="num ${cls(M.totalReturn(c.h.p))}">${pct(M.totalReturn(c.h.p), 0)}</td><td class="num">${pctPlain(M.stdev(M.simpleReturns(c.h.p)) * Math.sqrt(365), 0)}</td></tr>`).join('') + '</tbody>';
  $('pfWeights').querySelectorAll('input[data-w]').forEach(inp => inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    if (v > 0) pf.weights.set(inp.dataset.w, v); else pf.weights.delete(inp.dataset.w);
    document.querySelectorAll('.presets button').forEach(b => b.setAttribute('aria-pressed', 'false'));
    renderPortfolio();
  }));
}
function renderPortfolio() {
  const coins = riskCoins();
  const weights = [...pf.weights.values()];
  const total = weights.reduce((a,b) => a+b, 0);
  const amount = $('pfAmount').valueAsNumber;
  const rf = $('pfRf').valueAsNumber / 100;
  const level = Number($('pfLevel').value);
  const confidence = $('pfLevel').selectedOptions[0].text;
  const cash = $('pfCash').valueAsNumber;
  const budget = $('pfBudget').valueAsNumber;
  $('pfCashLabel').textContent = cash+'%';
  $('pfSplit').textContent = '';
  $('pfHoldings').hidden=true;
  $('pfBaseLabel').textContent = '';
  $('pfSuggestion').textContent = '';
  $('pfFit').disabled = $('pfPin').disabled = true;
  $('pfFit').textContent='Build from VaR';
  $('pfCompare').hidden = true;
  function clear(message) {
    $('pfTotal').textContent = message;
    $('pfStats').replaceChildren();
    $('valuation').textContent = message;
    drawAllocation([]);
    $('pfWindow').textContent = $('pfNote').textContent = '';
    $('pfTail').hidden = $('pfBreakdown').hidden = $('pfDownload').disabled = true;
    pf.chart?.destroy(); pf.chart = null;
    $('pfChart').parentElement.hidden = true;
  }
  if (!coins.length) return clear('No eligible history available. Check the saved data files.');
  if (document.querySelector('#pfWeights input:invalid')) return clear('Each weight must be between 0% and 100%.');
  if (!weights.length) return clear('Enter a positive weight or choose a preset.');
  if (!(amount >= 100) || !(rf >= 0 && rf <= .2)) return clear('Enter at least $100 and a risk-free rate between 0% and 20%.');
  const result = M.compareMixes(coins,{weights:pf.weights,cash},pf.base,level);
  const risk = result?.current.risk;
  if (!risk || risk.returns.length < 30) return clear('These assets need at least 30 shared, consecutive daily returns.');
  $('pfTotal').textContent = 'Total weight ' + total.toFixed(2) + '%' + (Math.abs(total-100) > .001 ? ' · scaled to 100%' : '');
  $('pfTail').hidden = $('pfBreakdown').hidden = $('pfDownload').disabled = false;
  $('pfChart').parentElement.hidden = !hasCharts();
  const { returns:r, t, threshold:VaR, es:ES, normalized:w, tail, contributions } = risk;
  const {current,baseline} = result;
  const {port,assets:picked}=current;
  const saved = !$('pfReset').hidden;
  const baseName = saved ? 'Saved mix' : 'Bitcoin only';
  const describe = mix => mix.assets.map((a,i)=>a.symbol+' '+pctPlain(mix.risk.normalized[i],1)).join(' · ');
  $('pfBaseLabel').textContent='Baseline · '+(saved ? describe(baseline) : baseName);
  $('pfPin').disabled=false;
  $('pfCompare').hidden=false;
  $('pfSplit').textContent=describe(current);
  $('pfHoldings').hidden=false;
  $('pfAmounts').innerHTML=picked.map((c,i)=>
    '<tr><th>'+esc(c.symbol)+'</th><td>'+pctPlain(w[i],1)+'</td><td>'+usd(amount*w[i],{digits:2})+'</td></tr>').join('');
  $('pfCashLabel').textContent=cash+'% · '+usd(amount*cash/100,{digits:2});
  $('pfCash').setAttribute('aria-valuetext',cash+'% cash');
  const target=M.reserveForVaR(current.fullVaR,amount,budget);
  $('pfFit').disabled=target==null || target===cash;
  $('pfFit').textContent=target===cash?'Target met':'Build from VaR';
  $('pfSuggestion').textContent=target==null ? 'Enter a nonnegative dollar amount.' :
    'At '+confidence+', the fully invested mix had a one-day VaR of '+usd(amount*current.fullVaR,{digits:2})+
    '. '+(target===cash?'Current mix matches the target.':target===0?'No cash needed for this budget.':'Target reserve '+target+'% ('+usd(amount*target/100,{digits:2})+').');
  $('pfFit').onclick=()=>{ $('pfCash').value=target; renderPortfolio(); };
  const limit=budget/amount;
  const breaches = r.filter(x=>-x>limit+1e-12);
  $('pfBudgetResult').textContent=target==null?'Enter a budget to check past losses.':
    'Losses exceeded '+usd(budget,{digits:2})+' on '+breaches.length+' of '+r.length+
    ' days.'+(breaches.length?' Average loss on those days was '+usd(-amount*M.mean(breaches),{digits:2})+'.':'')+
    ' Each day uses the starting investment. Larger future losses are possible.';
  const vol = M.stdev(r) * Math.sqrt(365);
  const avgVol = risk.daily.reduce((sum,rs,i) => sum + w[i]*M.stdev(rs)*Math.sqrt(365), 0);
  const end = port.value[port.value.length - 1];
  const dd = M.maxDrawdown(port.value).drawdown;

  const money = x => usd(x, { digits: 0 });
  const asUSD=x=>usd(x,{digits:2});
  const asPct=x=>pctPlain(x,1);
  const changes=[
    ['Return',baseline.port.value.at(-1)-1,end-1,asPct,1],
    ['Max drawdown',M.maxDrawdown(baseline.port.value).drawdown,dd,asPct,1],
    ['1-day VaR · '+confidence,amount*baseline.risk.threshold,amount*VaR,asUSD,-1],
    ['Expected shortfall',amount*baseline.risk.es,amount*ES,asUSD,-1]
  ];
  $('pfDiff').innerHTML=changes.map(([label,base,now,fmt,direction])=>{
    const diff=now-base;
    const rounded=Number((diff*(fmt===asPct?100:1)).toFixed(fmt===asPct?1:2));
    const delta=fmt===asPct?Math.abs(rounded).toFixed(1)+' pp':asUSD(Math.abs(rounded));
    return '<tr><th>'+label+'</th><td>'+fmt(base)+'</td><td>'+fmt(now)+'</td><td class="'+cls(rounded*direction)+'">'+(rounded>0?'+':rounded<0?'−':'')+delta+'</td></tr>';
  }).join('');
  const stats = [
    ['Ending value', money(amount * end), cls(end - 1)],
    ['Period return', pct(end - 1, 1), cls(end - 1)],
    ['Vs. baseline', (end<baseline.port.value.at(-1)?'−':end>baseline.port.value.at(-1)?'+':'')+asUSD(amount*Math.abs(end-baseline.port.value.at(-1))),cls(end-baseline.port.value.at(-1))],
    ['Annualised volatility', pctPlain(vol, 0)],
    ['Max drawdown', pctPlain(dd, 0), 'down'],
    ['1-day VaR, ' + confidence, `${money(amount * VaR)} (${pctPlain(VaR, 1)})`, 'down'],
    ['Expected shortfall, ' + confidence, `${money(amount * ES)} (${pctPlain(ES, 1)})`, 'down'],
    ['Sharpe ratio', num(M.sharpe(r, rf))],
    ['Sortino ratio', num(M.sortino(r, rf))],
  ];
  const statCards = stats.map(([k, v, k2]) => `<div><dt>${k}</dt><dd class="${k2 || ''}">${v}</dd></div>`);
  $('valuation').innerHTML = statCards.slice(0,3).join('');
  $('pfStats').innerHTML = statCards.slice(3).join('');
  const dollars = x => (x < 0 ? '−' : '') + usd(Math.abs(x * amount), {digits:2});
  $('pfWindow').textContent = dateLabel(t[0]) + ' – ' + dateLabel(t.at(-1)) + ' · ' + r.length + ' daily returns';
  const max = Math.max(...contributions.map(Math.abs), 1e-12);
  const rows = picked.map((c,i) => ({symbol:c.symbol,weight:w[i],loss:contributions[i]}));
  drawAllocation(rows);
  $('pfBars').innerHTML = rows.sort((a,b) => b.loss-a.loss).map(row =>
    `<div class="pf-bar"><b>${esc(row.symbol)}</b><span>${pctPlain(row.weight,1)}</span><i aria-hidden="true"><em style="width:${100*Math.abs(row.loss)/max}%;background:${row.loss<0?'var(--up)':'var(--accent)'}"></em></i><strong>${dollars(row.loss)}</strong></div>`).join('');
  $('pfExplanation').textContent = 'Average weighted loss on the ' + tail.length + ' days at or beyond portfolio VaR. Negative contributions offset losses.' + (tail.length < 10 ? ' Small sample. Estimates are sensitive to individual days.' : '');
  const worst = tail[0];
  $('pfNote').textContent = `The worst day was ${dateLabel(worst.date)} (${pct(-worst.loss,2)}). On a fixed ${money(amount)} exposure, average loss across the tail was ${dollars(ES)}.` +
    (picked.length>1 ? ` Annualized volatility was ${pctPlain(vol,1)}, versus ${pctPlain(avgVol,1)} for the weighted average of individual volatilities.` : '');
  if (cash===100) {
    $('pfNote').textContent='Cash earns zero in this simulation. Every day has the same return, so all days tie at the threshold.';
    $('pfExplanation').textContent='All daily losses were zero. The reserve is held in cash throughout.';
  }
  const headings = ['Date (UTC)','Portfolio loss',...picked.map(c=>c.symbol)];
  $('pfDays').innerHTML = '<thead><tr>'+headings.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
    tail.map(day=>'<tr><td>'+esc(day.date)+'</td>'+[day.loss,...day.components].map(x=>'<td>'+dollars(x)+'</td>').join('')+'</tr>').join('')+'</tbody>';
  $('pfDownload').onclick = () => {
    const header = ['Date UTC','Confidence','Notional USD','Portfolio loss USD',...picked.map((c,i)=>c.symbol.replace(/[^A-Za-z0-9]/g,'')+' loss USD ('+pctPlain(w[i],4)+')')];
    const csv = [header,...tail.map(day=>[day.date,confidence,amount,...[day.loss,...day.components].map(x=>(x*amount).toFixed(6))])].map(row=>row.join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    link.download = 'portfolio-tail-'+confidence+'-'+t.at(-1)+'.csv';
    link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  if (!hasCharts()) return;
  const data = { labels: port.t, datasets: [
    { label: 'Portfolio', data: port.value.map(v => v * amount), fill: 'start',
      backgroundColor({chart}) {
        if (!chart.chartArea) return 'transparent';
        const {top,bottom}=chart.chartArea;
        const wash=chart.ctx.createLinearGradient(0,top,0,bottom);
        wash.addColorStop(0,'#3b789542');
        wash.addColorStop(1,'#4a809500');
        return wash;
      }, borderColor: css('--accent'), borderWidth: 2.25, pointRadius: 0, tension: 0 },
    { label: baseName, data: baseline.port.value.map(v=>v*amount), borderColor: css('--grey'), borderWidth: 1.5, borderDash: [5, 3], pointRadius: 0, tension: 0 },
  ] };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: true, position: 'top', align: 'start', labels: { boxWidth: 14, boxHeight: 2 } }, tooltip: { callbacks: { title: i => dateLabel(i[0].label), label: i => `${i.dataset.label}: ${money(i.raw)}` } } },
    scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 4 : 6, maxRotation: 0, callback(v) { return new Date(this.getLabelForValue(v) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }); } } },
      y: { position: 'right', ticks: { maxTicksLimit: 5, callback: v => money(v) } } },
  };
  if (pf.chart) { pf.chart.data = data; pf.chart.options = options; pf.chart.update('none'); }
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
  $('pfPin')?.addEventListener('click',()=>{
    pf.base={weights:new Map(pf.weights),cash:$('pfCash').valueAsNumber};
    $('pfReset').hidden=false;
    renderPortfolio();
  });
  $('pfReset')?.addEventListener('click',()=>{
    pf.base=bitcoinBase();
    $('pfReset').hidden=true;
    renderPortfolio();
  });
  ['pfAmount', 'pfRf', 'pfLevel', 'pfCash', 'pfBudget'].forEach(id => $(id)?.addEventListener('input', renderPortfolio));
  $('coinPick')?.addEventListener('change', e => select(e.target.value));
}

async function refresh() {
  const snapMarkets = state.snapshot ? null : await loadSnapshot();
  await loadMarkets(snapMarkets);
  renderStatus(); renderKpis(); renderTable(); fillWeeks();
  const c = state.coins.find(x => x.id === state.selected);
  if (!c && $('dPrice')) {renderDetail();return;}
  if (c && $('dPrice')) {
    $('dPrice').textContent = usd(c.price);
    $('dChange').innerHTML = '<span class="'+cls(c.ch24)+'">'+pct(c.ch24,2)+'</span> <span class="muted small">24h</span>';
  }
}

async function start() {
  chartDefaults();
  wire();
  skeleton();
  const page=document.body.dataset.page;
  const quotes=['market','coin'].includes(page);
  const snap = await loadSnapshot();
  if (snap) {
    state.coins=snap.coins.map(c=>enrich({...c}));
    state.source='snapshot';
    state.updated=new Date(snap.generated);
  } else if (quotes) {
    try {await loadMarkets(null);} catch {renderStatus(true);}
  }
  if(!state.coins.length) {
    renderStatus(true);
    for(const id of ['pfTotal','miningStatus','btStatus','focusNote','chartNote']) {
      if($(id))$(id).textContent='Could not load the data. Check the server and reload.';
    }
    if($('rows'))$('rows').innerHTML='<tr><td colspan="9">No quotes available.</td></tr>';
    throw new Error('No market data available');
  }
  renderStatus();
  const btc=state.snapshot?.coins[BTC];
  const eligible=riskCoins();
  if (page==='portfolio') {
    pfPreset('6040');
  } else if (page==='risk') {
    riskView(eligible);
    renderScatter();renderHeat();renderRiskTable();
  } else if (page==='mining') {
    miningView(btc);
  } else if (quotes) {
    renderKpis();renderTable();renderDetail();
    marketView(btc,eligible.length);
    fillWeeks();
    if(snap) refresh().catch(()=>renderStatus(true));
    setInterval(()=>{if(!document.hidden)refresh().catch(()=>renderStatus(true));},REFRESH_MS);
  }
}

start().then(()=>window.dispatchEvent(new Event('dashboard-ready'))).catch(error=>{
  console.error('Dashboard startup failed', error);
  window.dispatchEvent(new Event('dashboard-failed'));
});
