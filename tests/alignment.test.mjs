import test from 'node:test';
import assert from 'node:assert/strict';
import { annualisedVol, rollingVol, versus } from '../assets/metrics.js';

test('a bad quote removes both adjacent returns from both legs', () => {
  const t = ['2024-02-26', '2024-02-27', '2024-02-28', '2024-02-29', '2024-03-01', '2024-03-02'];
  const prices = [8, 10, 4, 9, 8, 10];
  const asset = { t, p: prices.map(p => p ** 2) };
  for (const bad of [0, null, NaN, Infinity]) {
    const benchmark = { t, p: [...prices] };
    benchmark.p[2] = bad;
    const result = versus(asset, benchmark);
    assert.equal(result.days, 3);
    assert.ok(Math.abs(result.beta - 2) < 1e-10);
    assert.ok(Math.abs(result.correlation - 1) < 1e-10);
    assert.equal(versus(benchmark, asset).days, 3);
  }
});

test('a calendar gap on either or both legs never becomes a one-day return', () => {
  const full = { t: ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04'], p: [1, 2, 3, 4] };
  const gap = { t: [full.t[0], full.t[2], full.t[3]], p: [1, 3, 4] };
  for (const [a, b] of [[full, gap], [gap, full], [gap, gap]]) {
    assert.equal(versus(a, b).days, 1);
    assert.ok(Number.isNaN(versus(a, b).beta));
  }
});

test('rolling risk resumes after a full window and never uses a future quote', () => {
  const prices = [8, 10, null, 11, 9, 12];
  const result = rollingVol(prices, 2);
  assert.deepEqual(result, [null, null, null, null, null, annualisedVol([11, 9, 12])]);
  assert.deepEqual(rollingVol([...prices, 95, 1], 2).slice(0, prices.length), result);
  assert.throws(() => rollingVol(prices, 1), RangeError);
});
