import {simpleReturns, quantile, mean, valueAtRisk} from './metrics.js?v=26';

// A snapshot can be taken while the current UTC candle is still forming.
// Only use the latest uninterrupted run of actual closes. Never forward-fill.
export function closedSeries(s, generated) {
  const cutoff = new Date(generated).toISOString().slice(0,10);
  let end = s.t.findIndex(date => date >= cutoff);
  if (end < 0) end = s.t.length;
  let start = end;
  while (start > 0 && end-start < 366) {
    const i = start-1;
    if (!(s.p[i] > 0 && Number.isFinite(s.p[i])) || !Number.isFinite(Date.parse(s.t[i]))) break;
    if (start < end && Date.parse(s.t[start])-Date.parse(s.t[i]) !== 86400000) break;
    start--;
  }
  return {...s, t:s.t.slice(start,end), p:s.p.slice(start,end), v:s.v?.slice(start,end)};
}

// Walk-forward one-day historical forecasts. The observation at i never
// enters its own estimate. Ties at the threshold are not strict exceptions.
export function backtest(series, window = 90, level = .95) {
  if (!Number.isInteger(window) || window < 20 || !(level>0 && level<1)) throw new RangeError('Invalid backtest parameters');
  const r = simpleReturns(series.p);
  if (r.length !== series.t.length-1 || r.length<=window ||
      series.t.some((t,i)=>i && Date.parse(t)-Date.parse(series.t[i-1])!==86400000)) return null;
  const forecasts = [];
  for (let i=window;i<r.length;i++) {
    const threshold=valueAtRisk(r.slice(i-window,i),level);
    forecasts.push({date:series.t[i+1], loss:-r[i], threshold, breach:-r[i]>threshold});
  }
  const n=forecasts.length, hits=forecasts.filter(x=>x.breach).length, p=1-level;
  // Kupiec unconditional coverage LR with the continuous limit at zero counts.
  const ll = a => (hits ? hits*Math.log(a):0) + (n>hits ? (n-hits)*Math.log1p(-a):0);
  const lr = Math.max(0,2*(ll(hits/n)-ll(p)));
  return {forecasts,hits,n,expected:n*p,lr,rate:hits/n};
}

export const baseline = Object.freeze({
  tariffA:4.5, tariffB:7.5, growthA:6, growthB:-4, difficulty:100, growthD:12,
  efficiency:8, hardware:10, pool:2, fees:.15, discount:8, subsidyYear:3,
  powerVol:20, btcVol:55, rho:.25, drift:0, reversion:1.5, difficultyVol:15, entry:0
});

// Compare new equipment vintages. TH/s × J/TH = watts at the miner.
export function vintage(cfg, t) {
  const difficulty=cfg.difficulty*1e12*(1+cfg.growthD/100)**t;
  const reward=(t+1>=cfg.subsidyYear?1.5625:3.125)+cfg.fees;
  const rate=cfg.discount/100;
  const annuity=rate===0 ? 1/3 : rate/(1-(1+rate)**-3);
  const sites = [
    [100,18,1.1,.95,cfg.tariffA,cfg.growthA,14],
    [60,24,1.18,.90,cfg.tariffB,cfg.growthB,11]
  ].map(([speed,joules,pue,uptime,cents,growth,price])=>{
    const kwh=24*speed*joules*(1-cfg.efficiency/100)**t*pue*uptime/1000;
    const tariff=cents/100*(1+growth/100)**t;
    const mined=speed*1e12*86400*uptime*reward*(1-cfg.pool/100)/(difficulty*2**32);
    const power=kwh*tariff, overhead=speed*.001;
    const capital=price*speed*(1-cfg.hardware/100)**t*annuity/365;
    return {kwh,tariff,power,overhead,mined,capital,cash:(power+overhead)/mined};
  });
  const sum=field=>sites[0][field]+sites[1][field];
  const mined=sum('mined'), cash=(sum('power')+sum('overhead'))/mined;
  return {sites,mined,cash,full:cash+sum('capital')/mined,tariff:100*sum('power')/sum('kwh'),
    midpoint:50*(sites[0].tariff+sites[1].tariff)};
}

export function dispatch(sites,spot,powerFactor=1) {
  let fixed=0,flex=0,active=0;
  for (const s of sites) {
    const margin=spot*s.mined-s.power*powerFactor-s.overhead;
    fixed+=margin-s.capital;
    flex+=Math.max(0,margin)-s.capital;
    if (margin>=0) active++;
  }
  return {fixed,flex,active,gain:flex-fixed};
}

// Seeded common shocks make slider comparisons reproducible.
function gaussianPair(seed) {
  let counter=seed>>>0;
  const random=()=>((counter=(Math.imul(1664525,counter)+1013904223)>>>0)+.5)/4294967296;
  return ()=>{
    const radius=Math.sqrt(-2*Math.log(random())), theta=2*Math.PI*random();
    return [radius*Math.cos(theta),radius*Math.sin(theta)];
  };
}

// A single installed vintage over 12 months, with no upgrade midyear.
// Cash flows are paid at month-end and activity is chosen at month-start.
export function simulate(cfg,spot,paths=2500,seed=1729) {
  if (!(spot>0 && Number.isFinite(spot) && Number.isInteger(paths) && paths>0 &&
        Math.abs(cfg.rho)<=1 && cfg.difficulty>0 && cfg.pool<100)) throw new RangeError('Invalid simulation inputs');
  const z=gaussianPair(seed), sv=cfg.btcVol/100, ev=cfg.powerVol/100, rho=cfg.rho;
  // A separate stream keeps the price and power draws unchanged across scenarios.
  const dz=gaussianPair(seed ^ 0x9e3779b9);
  const dv=cfg.difficultyVol/100;
  const phi=Math.exp(-cfg.reversion/12);
  const noise=ev*Math.sqrt(cfg.reversion===0 ? 1/12 : (1-phi*phi)/(2*cfg.reversion));
  const months=Array.from({length:12},(_,m)=>({
    sites:vintage({...cfg,hardware:0,efficiency:0},m/12).sites,
    discount:365/12/(1+cfg.discount/100)**((m+1)/12)
  }));
  const outcomes=[];
  for(let i=0;i<paths;i++){
    let price=spot, energy=1, fixed=0, flex=0;
    let logPower=0, variance=0, difficultyRatio=1, response=0;
    for(const [m,{sites,discount}] of months.entries()){
      if (m) {
        const [a,b]=z();
        const correlated=rho*a+Math.sqrt(1-rho*rho)*b;
        price*=Math.exp((cfg.drift/100-sv*sv/2)/12 + sv*a/Math.sqrt(12));
        logPower=phi*logPower+noise*correlated;
        variance=phi*phi*variance+noise*noise;
        energy=Math.exp(logPower-variance/2);
        difficultyRatio*=Math.exp((response-dv*dv/2)/12 + dv*dz()[0]/Math.sqrt(12));
      }
      // Scaling revenue by inverse difficulty is equivalent to scaling expected output.
      const flow=dispatch(sites,price/difficultyRatio,energy);
      const avoidable=sites.reduce((sum,s)=>sum+s.power*energy+s.overhead,0);
      const revenue=sites.reduce((sum,s)=>sum+s.mined*price/difficultyRatio,0);
      response=cfg.entry/100*Math.tanh(Math.log(revenue/avoidable));
      fixed+=flow.fixed*discount;
      flex+=flow.flex*discount;
    }
    outcomes.push({fixed,flex});
  }
  const flexible=outcomes.map(o=>o.flex), gains=outcomes.map(o=>o.flex-o.fixed);
  return {paths, fixed:mean(outcomes.map(o=>o.fixed)), flex:mean(flexible), gain:mean(gains),
    low:quantile(flexible,.05), high:quantile(flexible,.95),
    negative:flexible.filter(x=>x<0).length/paths, outcomes};
}


// Central differences at common random numbers. Dollar PV changes per 1% shock.
export function sensitivities(cfg, spot, paths=2500) {
  function compare(make) {
    const lo=make(.99), hi=make(1.01);
    return {flex:(hi.flex-lo.flex)/2, gain:(hi.gain-lo.gain)/2};
  }
  return [
    ['BTC price',compare(m=>simulate(cfg,spot*m,paths))],
    ['Both tariffs',compare(m=>simulate({...cfg,tariffA:cfg.tariffA*m,tariffB:cfg.tariffB*m},spot,paths))],
    ['Difficulty',compare(m=>simulate({...cfg,difficulty:cfg.difficulty*m},spot,paths))]
  ];
}
