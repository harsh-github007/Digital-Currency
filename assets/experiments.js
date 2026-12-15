import './sketch.js?v=26';
import './motion.js?v=26';
import './usage.js?v=26';
import D from './findings.js?v=26';

const $=id=>document.getElementById(id);
const num=(x,n=2)=>x==null?'—':x.toLocaleString('en-US',{maximumFractionDigits:n,minimumFractionDigits:n});
const pct=(x,n=1)=>x==null?'—':num(x*100,n)+'%';
const usd=x=>'$'+num(x,0);
const range=a=>a[0]+' – '+a.at(-1);
const set=(id,v)=>{$(id).textContent=v};
const node=(tag,content)=>{const e=document.createElement(tag);e.textContent=content;return e;};
let chart;
const colors=['#245677','#007970','#c35426','#426696'];
const state={};
let active;
function select(key,title,choices,initial=0){
  const field=node('label',title);
  const menu=node('select','');
  choices.forEach(v=>menu.add(new Option(v,v)));
  menu.value=state[key]??choices[initial];
  menu.id=key;
  menu.onchange=()=>{state[key]=menu.value;draw(key);};
  field.append(menu);$('options').append(field);
  return menu.selectedIndex;
}
function summary(question,sample,stats,insight,warning,tip){
  set('question',question);set('sample',sample);set('insight',insight);
  set('warning',warning);set('instruction',tip);
  $('metrics').replaceChildren(...stats.map(([label,value,note])=>{
    const block=node('div','');block.className='kpi';
    const labelElement=node('span',label);labelElement.className='label';
    block.append(labelElement,node('b',value),node('small',note));return block;
  }));
}
function table(title,head,rows,download){
  set('resultTitle',title);
  const t=$('results');t.replaceChildren();
  const h=t.createTHead().insertRow();head.forEach(c=>h.append(node('th',c)));
  const body=t.createTBody();
  rows.forEach(values=>{const tr=body.insertRow();values.forEach(x=>tr.insertCell().textContent=x);});
  $('export').onclick=()=>{
    const items=download||[head,...rows];
    const csv=items.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    a.download='crypto-risk-'+active+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
}
function graph(title,labels,series,fmt,type='line'){
  set('chartTitle',title);
  if(!window.Chart){set('plot','Chart unavailable. See the results below.');return;}
  const canvas=$('evidenceChart');canvas.setAttribute('aria-label',title);
  const data={labels,datasets:series.map(([label,data,options={}],i)=>({
    label,data,borderColor:colors[i],borderWidth:type==='line'?1.9:0,
    pointRadius:0,backgroundColor:colors[i],...options}))};
  chart=new Chart(canvas,{type,data,options:{responsive:true,maintainAspectRatio:false,animation:false,
    interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'bottom',labels:{boxWidth:12,boxHeight:3,color:'#423d4c'}},
      tooltip:{callbacks:{label:i=>i.dataset.label+'  '+fmt(i.raw)}}},
    scales:{x:{grid:{display:false},ticks:{maxRotation:0,maxTicksLimit:innerWidth<520?3:7}},
      y:{position:'right',ticks:{callback:v=>fmt(v),maxTicksLimit:6},grid:{color:'#e3e9ec'}}}}});
}
const sample='BTC  ·  Estimation '+range(D.trainDates)+'  ·  Holdout '+range(D.testDates);
const panel='Eight assets  ·  '+D.ntrain+' training returns from '+D.panelStart+'  ·  120 test returns ending '+D.dates.at(-1);
const pc=x=>pct(x,1);
function mining(){
  const m=D.mining, names=Object.keys(m.cases);
  const name=names[select('region','Power / efficiency',names,1)], c=m.cases[name];
  const plot=select('miningChart','Show',['Costs and BTC','Forecast errors','Tariffs','Difficulty']);
  const delta=c.model.map((f,i)=>(f-c.actual[i])**2-(c.benchmark[i]-c.actual[i])**2);
  summary('Do mining costs help predict returns?',
    'Monthly BTC  ·  '+range(m.months)+'  ·  Expanding regression after 48 training pairs',
    [['Forecasts',c.actual.length,'One month ahead'],['Model RMSE',pct(c.rmse,2),'Log returns'],['Mean RMSE',pct(c.base,2),'Benchmark'],['Test R²',pct(c.r2,2),'Relative to benchmark']],
    'The '+name+' cost signal produced '+pct(Math.abs(c.r2))+' '+(c.r2<0?'more':'less')+' squared error than the expanding mean. The paired 95% interval for excess MSE is ['+num(c.interval[0],5)+', '+num(c.interval[1],5)+'].',
    'These are modeled costs. The blend assigns 50% of kWh to Texas, 30% to Washington and 20% to New York. Actual facility contracts and geographic shares are unknown.',
    'Switch from the blend to Median to isolate the effect of weighting. Percentages in blend names are annual improvements in J/TH. Single states and Median use 18%. Export includes monthly inputs and forecasts aligned to target months.');
  const mine=m.months;
  if(plot===0) graph('Estimated production cost and market price · USD per BTC',mine,[['Full cost',c.full],['BTC close',m.prices],['Cash cost',c.cash,{borderDash:[4,4]}]],usd);
  if(plot===1) graph('Cumulative excess squared error · below zero favors the model',mine.slice(49),[['Model less benchmark',delta.map((_,i)=>delta.slice(0,i+1).reduce((s,x)=>s+x,0))]],x=>num(x,3));
  if(plot===2) graph('Industrial electricity · three-month lag',mine,[['Selected',c.rate],['Median',m.cases.Median.rate,{borderDash:[5,4]}]],x=>num(x,2)+'¢');
  if(plot===3) graph('Average network difficulty · trillions',mine,[['Difficulty',m.difficulty]],x=>num(x,1)+'T');
  table('Regional and hardware sensitivity',['Assumption','Model RMSE','Mean RMSE','Test R²','Last full cost'],names.map(k=>{
    const a=m.cases[k];return [k,pct(a.rmse,2),pct(a.base,2),pct(a.r2,2),usd(a.full.at(-1))];
  }),[['target_month','scenario','usable_days','price','cash_cost','full_cost','tariff_cents','difficulty_trillions','fees_btc_per_block','log_return','predicted','mean_forecast','squared_error_difference'],
    ...mine.map((date,i)=>[date,name,m.days[i],m.prices[i],c.cash[i],c.full[i],c.rate[i],m.difficulty[i],m.fees[i],c.actual[i-49],c.model[i-49],c.benchmark[i-49],i>=49?delta[i-49]:null])]);
}
function vol(){
  const models=Object.keys(D.vol);
  const label=models[select('forecast','Forecast',models,3)],v=D.vol[label],h=D.heston;
  const chartMode=select('volView','Show',['One-day forecasts','Heston simulation']);
  const rows=models.map(k=>[k,num(D.vol[k].qlike,4),num(D.vol[k].mse,2),pct(D.vol[k].breach),num(D.vol[k].next,1)+'%']);
  const best=models.reduce((a,b)=>D.vol[a].qlike<D.vol[b].qlike?a:b);
  summary('Which volatility forecast held up?',sample,
    [['QLIKE',num(v.qlike,3),'Lower is better'],['Next volatility',num(v.next,1)+'%','Annualized at sample end'],['5% loss breaches',pct(v.breach),'Normal reference'],['Best QLIKE',best,'On this 365-day window']],
    best+' had the lowest average variance loss. The selected '+label+' estimate changes with observed returns. Model parameters stay fixed after training.',
    'The Heston paths use realized variance as a proxy and zero price drift. They illustrate dispersion over 30 days and are separate from the forecast ranking.',
    'Select Heston simulation for the 5th, 50th and 95th percentile returns across 8,000 paths. Export follows the displayed chart.');
  if(!chartMode){
    graph('One-day volatility forecasts · annualized',D.testDates,[[label,v.vol],['Rolling 30',D.vol['Rolling 30'].vol,{borderDash:[4,3]}]].slice(0,label==='Rolling 30'?1:2),x=>num(x,0)+'%');
    table('Holdout scores',['Estimator','QLIKE','Variance MSE','Breach rate','Next vol'],rows,
      [['date','btc_log_return_pct',...models.map(k=>k+' annualized pct')],...D.testDates.map((d,i)=>[d,D.testR[i],...models.map(k=>D.vol[k].vol[i])])]);
  }else{
    graph('Heston scenario · cumulative return from sample end',h.bands.map((_,i)=>'Day '+(i+1)),['5th','Median','95th'].map((s,j)=>[s,h.bands.map(x=>x[j])]),pc);
    table('Projected return percentiles',['Day','5th','Median','95th'],[1,7,14,21,30].map(i=>[i,...h.bands[i-1].map(pc)]),
      [['day','p05','median','p95'],...h.bands.map((b,i)=>[i+1,...b])]);
  }
}
function tail(){
  const u=select('threshold','Tail starts at',['90%','95%','97.5%'],1);
  const level=select('confidence','Confidence',['99%','99.5%','99.9%']);
  const mode=select('copula','View',['BTC extremes','BTC and ETH']);
  if(mode){
    const j=D.joint[2];
    summary('How often do BTC and ETH fall together?',panel,
      [['Correlation',num(j.rho,3),'From Kendall’s tau'],['Gaussian',pct(j.normal,2),'Joint 5% tails'],['Student t',pct(j.student,2),'Five degrees of freedom'],['Observed',pct(j.realized,2),'120 test days']],
      'The threshold for each asset is its own training quantile. Both losses must cross their respective thresholds on the same day.',
      'A copula describes dependence under fixed marginals. Observed exceptions also reflect changes in volatility. A 120-day test is short for joint extremes.',
      'Quantiles in this comparison are fixed. Export reports joint rates as fractions. Switch to BTC extremes to fit a single-asset tail.');
    $('options').querySelectorAll('label').forEach((l,i)=>l.hidden=i<2);
    graph('Joint loss frequencies',D.joint.map(j=>pct(j.p)),[['Gaussian','normal'],['Student t','student'],['Observed','realized']].map(([k,f])=>[k,D.joint.map(j=>j[f])]),x=>pct(x,2),'bar');
    table('Joint tail comparison',['Marginal tail','Gaussian','Student t','Observed'],D.joint.map(j=>[pc(j.p),pct(j.normal,2),pct(j.student,2),pct(j.realized,2)]),
      [['p','normal','student','observed'],...D.joint.map(j=>[j.p,j.normal,j.student,j.realized])]);return;
  }
  const r=D.tails[3*u+level];
  summary('What lies beyond the historical tail?',D.tailN+' BTC training returns since 2015  ·  Test '+range(D.testDates),
    [['Threshold loss',pct(r.u,2),r.n+' excesses'],['Shape ξ',num(r.shape,3),'Generalized Pareto'],['Tail VaR',pct(r.var,2),pct(r.confidence)+' confidence'],['Expected shortfall',pct(r.es,2),'Average beyond VaR']],
    'The fitted threshold was breached '+r.breaches+' times in 365 test days. The empirical quantile had '+r.histHits+' breaches. The nominal expectation is '+num(r.expected,2)+'.',
    'Moving the threshold higher leaves fewer observations to estimate shape. A single extreme loss can move the estimate materially.',
    'Raise the confidence and compare how far the fitted quantile extends beyond the data. Export includes all nine threshold and confidence combinations.');
  const series=D.tails.filter(v=>v.threshold===r.threshold);
  graph('One-day loss estimates by confidence',series.map(v=>pct(v.confidence)),[['Historical','historical'],['Tail VaR','var'],['Tail ES','es']].map(([s,f])=>[s,series.map(v=>v[f])]),pc,'bar');
  table('Sensitivity at '+pct(r.confidence)+' confidence',['Threshold','Sample','Shape','VaR','ES','Breaches'],D.tails.filter(v=>v.confidence===r.confidence).map(v=>[pc(v.threshold),v.n,num(v.shape,3),pct(v.var,2),pct(v.es,2),v.breaches]),
    [Object.keys(r),...D.tails.map(o=>Object.values(o))]);
}
function regimes(){
  const h=D.regime;
  const cutoff=[.5,.7,.9][select('state','Alert threshold',['50%','70%','90%'],1)];
  const n=h.prob.filter(x=>x>=cutoff).length;
  summary('When did BTC enter a high-volatility state?',sample,
   [['Calm state',num(h.vol[0],1)+'%','Training volatility'],['High state',num(h.vol[1],1)+'%','Training volatility'],['Alerts',n+' days','Probability ≥ '+pct(cutoff,0)],['High-state persistence',pct(h.persistence),'Estimated transition']],
   'The filter updates after each close. The latest high-state probability was '+pct(h.prob.at(-1))+'. Its one-step variance forecasts scored '+num(h.qlike,3)+' QLIKE.',
   'The separate change-point search looks at the entire test window. Its dates are retrospective and unavailable to a real-time forecast.',
   'Move the alert threshold to change how many dates qualify. Export includes all filtered probabilities and the retrospective break flags.');
  graph('Filtered probability of the high-volatility state',D.testDates,[['High state',h.prob],['Alert',h.prob.map(()=>cutoff),{borderDash:[5,3]}]],x=>pct(x,0));
  const cuts=[0,...D.breaks,D.testR.length];
  table('Retrospective variance segments',['From','Through','Days','Annualized RMS'],cuts.slice(1).map((b,i)=>{
    const a=cuts[i];return [D.testDates[a],D.testDates[b-1],b-a,num(Math.sqrt(365*D.testR.slice(a,b).reduce((s,r)=>s+r*r,0)/(b-a)),1)+'%'];
  }),[['date','log_return_pct','probability','alert','retrospective_break'],...D.testDates.map((d,i)=>[d,D.testR[i],h.prob[i],Number(h.prob[i]>=cutoff),Number(D.breaks.includes(i))])]);
}
function factors(){
  const network=select('factorMode','View',['Correlation network','Principal components'])===0;
  const k=select('pc','Component',['PC1','PC2','PC3']);
  const cut=[.65,.8,.9,.95][select('edge','Edge cutoff',['0.65','0.80','0.90','0.95'],1)];
  $('pc').parentElement.hidden=network;$('edge').parentElement.hidden=!network;
  const f=D.factors, names=D.assets;
  const edges=names.flatMap((_,i)=>names.map((_,j)=>[i,j,f.corr[i][j]]).filter(([a,b,r])=>a<b&&Math.abs(r)>=cut));
  summary('How much risk moves together?',panel,
   [['First component',pct(f.explained[0]),'Training variance'],['Test share',pct(f.holdout[0]),'Squared projections'],['First three',pct(f.holdout[2]),'Test share'],['Strong pairs',edges.length+' / 28','|Correlation| ≥ '+cut]],
   'A single common direction captures '+pct(f.holdout[0])+' of the held-out standardized return energy. Several assets can still share a large market exposure.',
   'The universe was selected after observing available histories. Component signs use BTC as the positive anchor. The lines describe correlation, without implying causality.',
   'Change the edge cutoff or switch to components. Each row below shows an asset’s coefficient in the first three directions learned from the training data.');
  if(network){
    $('network').hidden=false;$('plot').hidden=true;set('chartTitle','Training correlations · thicker lines indicate stronger links');
    const points=names.map((_,i)=>[245+153*Math.cos(i*Math.PI/4),151+119*Math.sin(i*Math.PI/4)]);
    $('network').innerHTML='<svg viewBox="0 0 490 304" role="img" aria-label="Correlation network of eight assets">'+
      edges.map(([a,b,r])=>'<line x1="'+points[a][0]+'" y1="'+points[a][1]+'" x2="'+points[b][0]+'" y2="'+points[b][1]+'" stroke="'+(r<0?'#245677':'#008270')+'" opacity=".48" stroke-width="'+(1+5*Math.abs(r)**6)+'"><title>'+names[a]+' / '+names[b]+' '+num(r,3)+'</title></line>').join('')+
      points.map(([x,y],i)=>'<g transform="translate('+x+' '+y+')"><rect x="-31" y="-14" width="62" height="28" rx="4" fill="#26475a"/><text text-anchor="middle" y="5" fill="white" font-size="14">'+names[i]+'</text></g>').join('')+'</svg>';
  }else graph('Held-out component scores · PC'+(k+1)+' explains '+pct(f.explained[k])+' in training',D.dates.slice(1),[['PC'+(k+1),f.scores.map(s=>s[k])]],x=>num(x,1));
  table('Training eigenvectors',['Asset','PC1','PC2','PC3'],names.map((n,i)=>[n,...f.axes[i].slice(0,3).map(x=>num(x,3))]),
    network?[['asset',...names],...names.map((n,i)=>[n,...f.corr[i]])]:[['date','PC1','PC2','PC3'],...f.scores.map((s,i)=>[D.dates[i+1],...s])]);
}
function allocation(){
  const a=D.allocation;
  const chosen=a[select('weights','Strategy',a.map(x=>x.strategy),1)];
  const cost=select('friction','One-way cost',['0 bp','10 bp','50 bp'],1);
  const display=select('allocationMode','Show',['Wealth','Weights']);
  const r=chosen.runs[cost];
  summary('Did optimization improve on equal weights?',panel,
    [['Test return',pct(r.ret),'After trading costs'],['Volatility',pct(r.vol),'Annualized'],['Drawdown',pct(r.dd),'Peak to trough'],['Turnover',pct(chosen.turnover),'Cumulative one-way']],
    chosen.strategy+' finished at '+usd(10000*r.wealth.at(-1))+' on $10,000, versus '+usd(10000*a[0].runs[cost].wealth.at(-1))+' for equal weights. The training portfolio stays fixed during the test.',
    'The assumed relative-return view and constraints matter. Highly concentrated solutions can coincide. Market impact, initial entry and final liquidation are excluded.',
    'Compare wealth with portfolio weights at different costs. Export includes daily wealth per dollar and each target weight. All portfolios rebalance daily.');
  if(display)graph('Target weights',D.assets,[['Selected',chosen.w],['Equal',a[0].w]],pc,'bar');
  else graph('Wealth from $10,000',D.dates,[['Selected',r.wealth.map(x=>x*10000)],['Equal',a[0].runs[cost].wealth.map(x=>x*10000),{borderDash:[4,4]}]].slice(0,chosen===a[0]?1:2),usd);
  table('Same dates and costs for all six strategies',['Portfolio','Return','Volatility','Drawdown','95% ES','Top weight'],
    a.map(x=>{const y=x.runs[cost];return [x.strategy,pct(y.ret,2),pct(y.vol,2),pct(y.dd,2),pct(y.es,2),pct(Math.max(...x.w))]}),
    [['date','strategy','bps','wealth',...D.assets],...a.flatMap(x=>x.runs[cost].wealth.map((y,i)=>[D.dates[i],x.strategy,r.bps,y,...x.w]))]);
}
const experiments={mining,vol,tail,regimes,factors,allocation};
function draw(key){
  chart?.destroy();chart=null;$('options').replaceChildren();
  $('plot').hidden=false;$('network').hidden=true;
  const hash=location.hash.slice(1);
  active=Object.hasOwn(experiments,hash)?hash:'mining';
  for(const link of $('experiments').children){
    if(link.hash==='#'+active)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('math').href='paper.html#'+active;
  experiments[active]();
  if(key)$(key)?.focus({preventScroll:true});
}
window.addEventListener('hashchange',()=>draw());
draw();

window.dispatchEvent(new Event('dashboard-ready'));
