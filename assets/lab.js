import {backtest, baseline, vintage, simulate, dispatch, sensitivities} from './research.js?v=26';
import {lastDays, totalReturn} from './metrics.js?v=26';

const el=id=>document.getElementById(id);
const number=(v,d=0)=>v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const usd=(v,d=0)=>(v<0?'−$':'$')+number(Math.abs(v),d);
const pct=(v,d=1)=>number(100*v,d)+'%';
const text=(id,value)=>{el(id).textContent=value;};
const wine='#245677', teal='#007762', slate='#7e8b95';
function csv(name,rows) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv'}));
  link.download=name+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function stats(id,values){
  el(id).replaceChildren(...values.map(([label,value,note])=>{
    const item=document.createElement('div');
    item.className='kpi';
    for(const [tag,msg] of [['span',label],['b',value],['small',note]]) {
      const node=document.createElement(tag);
      node.textContent=msg;
      if(tag==='span')node.className='label';
      item.append(node);
    }
    return item;
  }));
}
function table(id,columns,rows) {
  const t=el(id);t.replaceChildren();
  const head=t.createTHead().insertRow(), body=t.createTBody();
  for(const name of columns){
    const th=document.createElement('th');th.textContent=name;head.append(th);
  }
  for(const row of rows){
    const tr=body.insertRow();
    for(const cell of row)tr.insertCell().textContent=cell;
  }
}
function chart(id,labels,datasets,format,{type='line'}={}) {
  if(!window.Chart){if(el(id))el(id).parentElement.textContent='Chart unavailable. See the numerical results.';return;}
  const line='#4263791f', ink='#425562';
  const opts={responsive:true,maintainAspectRatio:false,animation:false,
    interaction:{mode:'index',intersect:false},
    plugins:{legend:{display:id!=='focus',position:'bottom',labels:{boxWidth:13,boxHeight:3,color:ink}},
      tooltip:{callbacks:{label:i=>i.dataset.label+'  '+format(i.raw)}}},
    scales:{x:{grid:{display:false},ticks:{color:ink,maxRotation:0,maxTicksLimit:innerWidth<600?3:6},display:id!=='focus'},
      y:{position:'right',grid:{color:line},border:{display:false},ticks:{color:ink,maxTicksLimit:5,callback:format}}}};
  const data={labels,datasets:datasets.map(d=>({pointRadius:0,borderWidth:2,...d}))};
  const old=Chart.getChart(el(id));
  if(old){old.data=data;old.options=opts;old.update();return;}
  new Chart(el(id),{type,data,options:opts});
}
export function marketView(btc,count){
  if(!el('focus'))return;
  text('coverage',count+' assets qualify for full risk analysis.');
  if(!btc?.p.length){text('focusNote','Saved BTC history unavailable.');return;}
  function draw(days) {
    const s=lastDays(btc,days);
    const close=s.p.at(-1),change=totalReturn(s.p);
    el('periodReturn').className=change>0?'up':change<0?'down':'';
    text('durationInk',(s.p.length-1)+'d');
    text('spot',usd(close,2));
    text('periodReturn',(change>0?'+':'')+pct(change,2));
    text('focusNote',s.t[0]+'   —   '+s.t.at(-1)+'  ·  '+(s.p.length-1)+' daily returns');
    chart('focus',s.t,[{label:'BTC',data:s.p,borderColor:'#205678',backgroundColor:'#527f9320',fill:'start'}],v=>usd(v));
    for(const button of el('periods').children){
      button.setAttribute('aria-pressed',String(+button.dataset.length===days));
      button.onclick=()=>draw(+button.dataset.length);
    }
  }
  draw(90);
}
export function riskView(coins) {
  if(!el('btAsset'))return;
  if(!coins.length){text('btStatus','No continuous history available.');return;}
  el('btAsset').replaceChildren(...coins.map(c=>new Option(c.symbol,c.id)));
  function draw(){
    const coin=coins.find(c=>c.id===el('btAsset').value);
    const w=+el('btWindow').value,level=+el('btLevel').value;
    const r=backtest(coin.h,w,level);
    el('btResult').hidden=el('btExport').disabled=!r;
    if(!r){text('btStatus','Choose a shorter history window.');return;}
    text('btStatus',coin.symbol+'  ·  '+r.forecasts[0].date+' to '+r.forecasts.at(-1).date+'  ·  Each forecast uses only the preceding '+w+' returns.');
    stats('btStats',[
      ['Exceptions',r.hits+' / '+r.n,'Actual losses above VaR'],
      ['Expected',number(r.expected,1),'At '+pct(level,1)+' confidence'],
      ['Breach rate',pct(r.rate,2),'Target '+pct(1-level)],
      ['Kupiec LR',number(r.lr,3),'Unconditional coverage']
    ]);
    text('btReadout','The realized breach rate was '+number(Math.abs(r.rate-(1-level))*100,2)+' percentage points '+(r.rate>1-level?'above':r.rate<1-level?'below':'from')+' the target. The test counts exceptions regardless of their size or clustering.');
    const rows=r.forecasts;
    chart('btChart',rows.map(f=>f.date),[
      {label:'Realized loss',data:rows.map(f=>f.loss),borderColor:slate,borderWidth:1.2,
        pointRadius:rows.map(f=>f.breach?4:0),pointBackgroundColor:wine,pointBorderColor:wine},
      {label:'Historical VaR',data:rows.map(f=>f.threshold),borderColor:teal}
    ],v=>pct(v));
    const breaches=rows.filter(r=>r.breach).sort((a,b)=>(b.loss-b.threshold)-(a.loss-a.threshold));
    table('exceptions',['UTC date','Realized loss','Forecast','Excess loss'],breaches.slice(0,10).map(f=>[f.date,pct(f.loss,2),pct(f.threshold,2),pct(f.loss-f.threshold,2)]));
    el('exceptions').closest('details').querySelector('summary').textContent=breaches.length?'Largest exceptions · '+Math.min(10,breaches.length)+' dates':'No exceptions in this window';
    el('btExport').onclick=()=>csv('forecast-'+coin.symbol+'-'+w+'-'+level,[
      ['date_utc','lookback','confidence','loss_fraction','var_fraction','breach'],
      ...rows.map(f=>[f.date,w,level,f.loss,f.threshold,Number(f.breach)])]);
  }
  for(const id of ['btAsset','btWindow','btLevel'])el(id).onchange=draw;
  draw();
}

const fields=[
  ['Power & equipment',[
    ['spot','BTC reference · USD',1000,300000,1],
    ['tariffA','Site A · ¢/kWh',1,20,.1],['tariffB','Site B · ¢/kWh',1,20,.1],
    ['growthA','A growth · %/yr',-20,30,1],['growthB','B growth · %/yr',-20,30,1],
    ['efficiency','J/TH decline · %/yr',0,25,1],['hardware','ASIC price decline · %/yr',-10,40,1]]],
  ['Network & financing',[
    ['difficulty','Initial difficulty · trillions',30,300,1],['growthD','Difficulty growth · %/yr',-25,50,1],
    ['subsidyYear','Subsidy cut · year',2,6,1],['fees','Fees · BTC/block',0,2,.01],['pool','Pool charge · %',0,6,.1],
    ['discount','Discount rate · %/yr',0,25,1]]],
  ['Simulation',[
    ['btcVol','BTC volatility · %/yr',0,120,1],['powerVol','Power volatility · %/yr',0,90,1],
    ['reversion','Power reversion / yr',0,6,.25],
    ['difficultyVol','Difficulty volatility · %/yr',0,65,1],['entry','Entry response · %/yr',0,75,1],
    ['rho','BTC / power correlation',-1,1,.05],['drift','BTC drift · %/yr',-50,50,1]]]
];

export function miningView(btc){
  if(!el('lab'))return;
  if(!btc?.p.length){text('miningStatus','BTC history unavailable. Reload to retry.');return;}
  el('lab').hidden=false;
  const reference=btc.p.at(-1);
  const cfg={...baseline,spot:reference};
  const presets={base:{},cheap:{hardware:30,efficiency:18},shock:{tariffA:8,tariffB:12,growthA:15,growthB:8,powerVol:40},tight:{difficulty:140,growthD:30}};
  const controls=[];
  for(const [title,group] of fields){
    const section=document.createElement('details');
    const head=document.createElement('summary');
    head.textContent=title;section.open=innerWidth>840 && title===fields[0][0];section.append(head);
    for(const [key,name,min,max,step] of group){
      const label=document.createElement('label'), input=document.createElement('input'), output=document.createElement('output');
      label.append(name,output,input);
      Object.assign(input,{type:'range',min,max,step,id:'mine-'+key});
      input.setAttribute('aria-label',name);
      const update=()=>{
        input.value=cfg[key];
        output.textContent=key==='spot'?usd(cfg.spot,2):key==='subsidyYear'&&cfg[key]===6?'After 5':cfg[key];
        input.setAttribute('aria-valuetext',output.textContent);
      };
      controls.push(update);
      input.oninput=()=>{cfg[key]=+input.value;el('scenario').value='custom';update();render();};
      section.append(label);
    }
    el('controls').append(section);
  }
  function preset(name){
    Object.assign(cfg,baseline,{spot:reference},presets[name]);
    el('scenario').value=name;controls.forEach(f=>f());render();
  }
  let pending;
  function render(){
    text('miningStatus','Saved BTC close '+usd(reference,2)+' on '+btc.t.at(-1)+' UTC · '+(cfg.spot===reference?'Using this close':'Using a custom price')+' · All facility and network inputs are illustrative.');
    const vintages=Array.from({length:5},(_,t)=>vintage(cfg,t));
    const v=vintages[0], years=vintages.map((_,i)=>'Year '+(i+1));
    const flows=vintages.map(v=>dispatch(v.sites,cfg.spot));
    const a=v.sites[0], b=v.sites[1];
    const active=v.sites.filter(site=>cfg.spot>=site.cash);
    for (const [i,site] of v.sites.entries()){
      const on=active.includes(site);
      el(i?'siteB':'siteA').classList.toggle('on',on);
      text(i?'bRun':'aRun',on?'Running':'Paused');
    }
    if(el('decision')){
      const sites = active.length===2 ? 'Both sites run' : !active.length ? 'Both sites pause' :
        active[0]===a ? 'Site A runs, site B pauses' : 'Site B runs, site A pauses';
      text('decision',sites+' at '+usd(cfg.spot)+' per BTC');
    }
    const total=field=>active.reduce((sum,site)=>sum+site[field],0);
    text('activeEnergy',number(total('kwh'),1)+' kWh/day used  ·  '+number(total('mined')*1e8,0)+' expected satoshis/day after pool fees');
    stats('miningKpis',[
      ['Cash cost',usd(v.cash),'Per BTC · year 1'],['Full cost',usd(v.full),'With equipment'],
      ['Power blend',number(v.tariff,2)+'¢','Per kWh'],['Sites running',flows[0].active+' / 2',usd(flows[0].gain,2)+' saved/day']
    ]);
    chart('cost',years,[
      {label:'Full cost',data:vintages.map(v=>v.full),borderColor:wine,pointRadius:3},
      {label:'Cash cost',data:vintages.map(v=>v.cash),borderColor:teal,pointRadius:3},
      {label:'BTC reference',data:years.map(()=>cfg.spot),borderColor:slate,borderDash:[5,4]}
    ],v=>usd(v));
    text('dispatchNote','Year 1 at '+usd(cfg.spot)+' per BTC. Site A '+(a.cash<=cfg.spot?'runs':'pauses')+' at a cash threshold of '+usd(a.cash)+'. Site B '+(b.cash<=cfg.spot?'runs':'pauses')+' at '+usd(b.cash)+'. Equipment charges continue at both sites.');
    table('vintages',['Vintage','Full / BTC','Cash / BTC','Blend ¢','Midpoint ¢','Active','Saved/day'],vintages.map((v,i)=>[years[i],usd(v.full),usd(v.cash),number(v.tariff,2),number(v.midpoint,2),flows[i].active,usd(flows[i].gain,2)]));
    el('saveCosts').onclick=()=>csv('mining-vintages',[
      ['year','full_usd_btc','cash_usd_btc','cents_kwh','midpoint_cents','sites_on','saved_usd_day','expected_btc_day',...Object.keys(cfg)],
      ...vintages.map((v,i)=>[i+1,v.full,v.cash,v.tariff,v.midpoint,flows[i].active,flows[i].gain,v.mined,...Object.values(cfg)])]);
    el('savePaths').disabled=true;
    clearTimeout(pending);
    pending=setTimeout(run,100);
  }
  function run(){
    const s=simulate(cfg,cfg.spot);
    table('sensitivities',['1% increase','Flexible PV change','Pause benefit change'],
      sensitivities(cfg,cfg.spot).map(([name,r])=>[name,usd(r.flex,2),usd(r.gain,2)]));
    stats('simKpis',[
      ['Always on',usd(s.fixed,2),'Mean PV'],['Can pause',usd(s.flex,2),'Mean PV'],
      ['Pause benefit',usd(s.gain,2),'Mean difference'],['Loss frequency',pct(s.negative),'With pausing']
    ]);
    const values=s.outcomes.flatMap(o=>[o.fixed,o.flex]);
    const low=Math.min(...values),step=(Math.max(...values)-low)/20 || 1;
    const bins=key=>{
      const counts=Array(20).fill(0);
      s.outcomes.forEach(o=>counts[Math.min(19,Math.floor((o[key]-low)/step))]++);
      return counts;
    };
    chart('distribution',Array.from({length:20},(_,i)=>usd(low+step*(i+.5))),[
      {label:'Always on',data:bins('fixed'),backgroundColor:'#baccd5',borderWidth:0},
      {label:'Can pause',data:bins('flex'),backgroundColor:teal,borderWidth:0}
    ],v=>number(v),{type:'bar'});
    text('simNote','With monthly pauses, discounted income after capital charges ranges from '+usd(s.low)+' to '+usd(s.high)+' across the middle 90% of paths. Bars count paths by USD bin midpoint. Seed 1729 is fixed for comparison.');
    el('savePaths').disabled=false;
    el('savePaths').onclick=()=>csv('mining-paths',[
      ['path','always_on_usd','can_pause_usd','gain_usd','seed',...Object.keys(cfg)],
      ...s.outcomes.map((o,i)=>[i+1,o.fixed,o.flex,o.flex-o.fixed,1729,...Object.values(cfg)])]);
  }
  el('scenario').onchange=e=>preset(e.target.value);
  el('resetMine').onclick=()=>preset('base');
  preset('base');
}
