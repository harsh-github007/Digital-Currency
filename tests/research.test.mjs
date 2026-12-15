import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {closedSeries,backtest,vintage,baseline,dispatch,simulate} from '../assets/research.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const series=n=>({t:Array.from({length:n},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10)),
  p:Array(n).fill(100),v:Array(n).fill(1)});

test('drop open UTC candle, preserve original and keep latest contiguous closes',()=>{
  const raw=series(8);
  raw.t[2]='2025-12-20';
  const s=closedSeries(raw,'2026-01-08T17:25:00Z');
  assert.deepEqual(s.t,raw.t.slice(3,7));
  assert.equal(s.p.length,4);
  assert.equal(s.v.length,4);
  assert.equal(raw.p.length,8);
  assert.deepEqual(closedSeries(series(8),'2026-01-09T00:00Z').p,Array(8).fill(100));
});

test('future losses never enter their own forecast or a previous forecast',()=>{
  const s=series(32);
  const before=backtest(s,20,.95);
  s.p[27]=5;
  const after=backtest(s,20,.95);
  assert.equal(after.n,11);
  assert.equal(after.forecasts[0].date,s.t[21]);
  assert.deepEqual(before.forecasts.slice(0,6),after.forecasts.slice(0,6));
  assert.equal(before.forecasts[6].threshold,after.forecasts[6].threshold);
  assert.equal(after.forecasts[6].breach,true);
  assert.equal(after.forecasts[6].loss,.95);
  assert(after.forecasts[7].threshold>0);
});

test('Kupiec likelihood handles zero and all exceptions, with strict ties',()=>{
  const r=backtest(series(121),20);
  assert.equal(r.hits,0);
  near(r.lr,-200*Math.log(.95));
  const a=series(22);a.p[21]=50;
  near(backtest(a,20).lr,-2*Math.log(.05));
  const bad=series(85);bad.t[5]=bad.t[6];
  assert.equal(backtest(bad,30),null);
  assert.equal(backtest(series(21),20),null);
  assert.throws(()=>backtest(series(50),20,1));
});

test('Python and JS independently reproduce all five equipment vintages',()=>{
  const python=JSON.parse(execFileSync('python3',['scripts/mining_baseline.py','--json'],{encoding:'utf8'}));
  const history=JSON.parse(readFileSync('data/history.json','utf8'));
  const spot=closedSeries(history.coins['btc-bitcoin'],history.generated).p.at(-1);
  assert.equal(python.rows.length,5);
  python.rows.forEach(([,full,cash,tariff,active,gain,reference],i)=>{
    const v=vintage(baseline,i),flow=dispatch(v.sites,spot);
    near(v.full,full);near(v.cash,cash);near(v.tariff,tariff);
    near(flow.active,active);near(flow.gain,gain);near(spot,reference);
  });
});

test('power blend uses energy weights and capital charges survive a shutdown',()=>{
  const v=vintage({...baseline,discount:0},0);
  const [a,b]=v.sites;
  near(a.kwh,24*100*18*1.1*.95/1000);
  near(v.tariff,(a.kwh*4.5+b.kwh*7.5)/(a.kwh+b.kwh));
  assert.notEqual(v.tariff,v.midpoint);
  const idle=dispatch(v.sites,0);
  assert.equal(idle.active,0);
  near(idle.flex,-(1400+660)/3/365);
  near(dispatch(v.sites,1e8).gain,0);
  near(vintage({...baseline,discount:0,difficulty:200},0).full,2*v.full);
});

test('zero volatility and flat costs collapse paths to the analytic annual result',()=>{
  const cfg={...baseline,powerVol:0,btcVol:0,difficultyVol:0,growthD:0,growthA:0,growthB:0,discount:0};
  const s=simulate(cfg,50000,32);
  const flow=dispatch(vintage(cfg,0).sites,50000);
  near(s.flex,365*flow.flex);
  near(s.fixed,365*flow.fixed);
  near(s.low,s.high);
});

test('paired shocks are reproducible and the flexible policy never loses to forced operation',()=>{
  for (const rho of [-1,.25,1]){
    const cfg={...baseline,rho};
    const s=simulate(cfg,50000,64);
    assert.deepEqual(s,simulate(cfg,50000,64));
    assert.ok(s.outcomes.every(o=>o.flex>=o.fixed-1e-8));
    near(s.flex-s.fixed,s.gain);
    assert.ok(s.low<=s.high);
  }
  assert.throws(()=>simulate({...baseline,rho:1.1},50000));
});

test('discounted gains match the difference in paired outcomes with stochastic difficulty',()=>{
  for (const reversion of [0,2,6]) {
    const result=simulate({...baseline,reversion,difficultyVol:35,entry:25},50000,100);
    near(result.gain,result.flex-result.fixed);
    assert(result.outcomes.every(o=>Number.isFinite(o.flex)&&o.flex>=o.fixed-1e-8));
  }
});

test('common random numbers show the signs of production sensitivities', async ()=>{
  const {sensitivities}=await import('../assets/research.js');
  const [spot,power,difficulty]=sensitivities(baseline,50000,120).map(row=>row[1]);
  assert(spot.flex>0 && power.flex<0 && difficulty.flex<0);
  assert(spot.gain<0 && power.gain>0 && difficulty.gain>0);
});
