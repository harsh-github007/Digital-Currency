import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../assets/metrics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// 100 daily returns: -10%, -9%, ..., +89% in steps of 1 percentage point
const ladder = Array.from({ length: 100 }, (_, i) => (i - 10) / 100);

test('quantile interpolates between order statistics', () => {
  close(M.quantile([1, 2, 3, 4], 0.5), 2.5);
  close(M.quantile([5, 1, 3], 0), 1);
  close(M.quantile([5, 1, 3], 1), 5);
});

test('historical VaR and expected shortfall at 95%', () => {
  // 5th percentile of the ladder sits at position 4.95 -> -5.05%
  close(M.valueAtRisk(ladder, 0.95), 0.0505);
  // the tail at or below -5.05% is -10% .. -6%, averaging -8%
  close(M.expectedShortfall(ladder, 0.95), 0.08);
  assert.ok(M.expectedShortfall(ladder) >= M.valueAtRisk(ladder));
  assert.ok(Number.isNaN(M.valueAtRisk([0.01, -0.02])));
});

test('Sharpe and Sortino', () => {
  const r = [0.02, -0.01, 0.03, -0.02, 0.01];
  const sd = M.stdev(r);
  close(M.sharpe(r), M.mean(r) / sd * Math.sqrt(365));
  close(M.sharpe(r, 0.0365), (M.mean(r) - 0.0001) / sd * Math.sqrt(365));
  const down = Math.sqrt((0.01 ** 2 + 0.02 ** 2) / 5);
  close(M.sortino(r), M.mean(r) / down * Math.sqrt(365));
  assert.ok(Number.isNaN(M.sortino([0.01, 0.02, 0.03]))); // no downside
});

test('rolling volatility is null until the window fills', () => {
  const p = Array.from({ length: 40 }, (_, i) => (i % 2 ? 110 : 100));
  const v = M.rollingVol(p, 30);
  assert.equal(v.length, 40);
  assert.equal(v[29], null);
  close(v[30], M.stdev(M.logReturns(p).slice(0, 30)) * Math.sqrt(365));
});

test('portfolio aligns dates, normalises weights and compounds daily', () => {
  const a = { t: ['d1', 'd2', 'd3', 'd4'], p: [100, 110, 121, 0] };
  const b = { t: ['d0', 'd1', 'd2', 'd3'], p: [50, 50, 45, 45] };
  const pf = M.portfolio([a, b], [3, 1]); // 75% / 25%
  assert.deepEqual(pf.t, ['d1', 'd2', 'd3']); // d0 only in b, d4 has a zero price
  close(pf.returns[0], 0.75 * 0.1 + 0.25 * -0.1);
  close(pf.returns[1], 0.75 * 0.1);
  close(pf.value[2], (1 + 0.05) * (1 + 0.075));
  assert.deepEqual(M.portfolio([a], [0]).returns, []);
});

const dated = prices => ({
  t: prices.map((_, i) => new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)),
  p: prices,
});
test('tail attribution uses portfolio loss dates and preserves hedge offsets', () => {
  const a = dated([...Array(20).fill(100), 80]);
  const b = dated([...Array(20).fill(100), 110]);
  const result = M.tailAttribution([a, b, dated([1])], [3, 1, 0]);
  assert.equal(result.tail[0].date, '2026-01-21');
  close(result.contributions[0], .15);
  close(result.contributions[1], -.025);
  close(result.es, .125);
  close(result.es, M.expectedShortfall(result.returns));
});
test('ties are kept and missing calendar days fail closed', () => {
  const flat = dated(Array(25).fill(3));
  assert.equal(M.tailAttribution([flat], [1], .99).tail.length, 24);
  for (const w of [[0], [-1], [Infinity], []]) assert.equal(M.tailAttribution([flat], w), null);
  flat.t.splice(5, 1); flat.p.splice(5, 1);
  assert.equal(M.tailAttribution([flat], [1]), null);
});
test('portfolio attribution reconciles at every confidence and for every tail day', () => {
  const series = [2, 3, 7].map(k => dated(Array.from({length:366}, (_,i) => 50 + Math.sin(i/k))));
  const weights = [4, 2, 1];
  const pf = M.portfolio(series, weights);
  for (const level of [.95, .975, .99]) {
    const r = M.tailAttribution(series, weights, level);
    close(r.threshold, M.valueAtRisk(pf.returns, level));
    close(r.contributions.reduce((a,b) => a+b), M.expectedShortfall(pf.returns, level));
    r.tail.forEach(day => close(day.components.reduce((a,b) => a+b), day.loss));
  }
});

test('historical VaR sizing rounds cash upward, including boundary cases',()=>{
  assert.equal(M.reserveForVaR(.06,10000,301),49.9);
  assert.equal(M.reserveForVaR(.06,10000,300),50);
  assert.equal(M.reserveForVaR(.06,10000,0),100);
  assert.equal(M.reserveForVaR(.06,10000,600),0);
  assert.equal(M.reserveForVaR(-.01,10000,10),0);
  assert.equal(M.reserveForVaR(.05,10000,-1),null);
});
test('both mixes share dates and cash scales daily risk and contributions',()=>{
  const t=Array.from({length:42},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
  const coins=['A','B'].map((id,i)=>({id,symbol:id,h:{t:t.slice(i),p:t.slice(i).map((_,j)=>100+j%5)}}));
  const mix=(id,cash)=>({weights:new Map([[id,1]]),cash});
  const {current,baseline}=M.compareMixes(coins,mix('A',40),mix('B',0),.95);
  assert.deepEqual(current.port.t,t.slice(1));
  assert.deepEqual(current.port.t,baseline.port.t);
  close(current.risk.threshold,.6*current.fullVaR);
  close(current.risk.contributions[1],0);
  close(current.risk.contributions[0],current.risk.es);
  const cash=M.compareMixes(coins,mix('A',100),mix('B',0),.95).current;
  close(cash.port.value.at(-1),1);
  close(cash.risk.es,0);
  coins[1].h.t.splice(15,1);
  assert.equal(M.compareMixes(coins,mix('A',0),mix('B',0),.95),null);
});
