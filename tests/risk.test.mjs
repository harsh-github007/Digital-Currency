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
