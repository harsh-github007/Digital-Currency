const examples = {
  market:['Read the market', 'Compare a saved Bitcoin close with the latest quote.',[
    'Switch the BTC chart between 7, 30 and 90 days or one year. The date range below the chart identifies the completed UTC days.',
    'Search the market table by name or ticker. Hide stablecoins and wrapped tokens to recalculate the summary for the remaining assets.',
    'Select an asset for its drawdown, volume and rolling volatility. The live quote and the saved daily close can differ.'
  ],'index.html'],
  coin:['Inspect an asset','Find when a large decline happened.',[
    'Choose Bitcoin or another listed asset. Pick a price window and read the peak and trough dates under the chart.',
    'Compare the rolling volatility chart with the drawdown dates. A large price move can affect the following 30 readings.',
    'The quote updates separately from risk estimates. Short or missing series may have fewer metrics.'
  ],'coin.html'],
  risk:['Test a loss forecast','Find how often the historical loss threshold failed.',[
    'Choose BTC, a 90-day lookback and 95% confidence. Each forecast uses only the preceding 90 returns.',
    'Count the red points. Each represents a day when the realized loss exceeded the threshold. Compare the observed count with the expected count.',
    'Change to 99%, then open Largest exceptions or export all forecasts. The test sample and the number of exceptions affect how much you can infer.'
  ],'risk.html'],
  portfolio:['Test a loss budget','Compare allocations on identical historical dates.',[
    'Choose a starting mix and save it as the baseline for this page. Otherwise the comparison uses Bitcoin. Both sides use the same starting investment and confidence level.',
    'Enter a one-day dollar loss budget and choose Build from VaR. This adjusts only the cash reserve, rounded up to 0.1 percentage points. Cash earns zero. Change the slider to try a different reserve.',
    'Compare returns, drawdown and average tail losses. Changes in rates use percentage points (pp). The budget check counts actual historical breaches. Neither VaR nor cash sizing guarantees a maximum future loss.'
  ],'portfolio.html'],
  mining:['Model a mining site','Test whether to pause a site when power becomes expensive.',[
    'Start with Base case. Compare the BTC reference with the cash threshold for each site. The drawing shows which sites would run in year one.',
    'Select Power shock. Watch the power paths, the number of active sites and the savings per day. Change just one tariff to isolate its effect.',
    'Compare Always on with Can pause across the same simulated paths. A positive pause benefit can coexist with a negative overall result. Export costs or paths to inspect the numbers. Reset restores the baseline.'
  ],'mining.html'],
  research:['Compare models','Choose a question and see how the estimates held up on later data.',[
    'Start with Mining costs. Compare the simulated three-state mix with the median and individual states. Negative out-of-sample R² means the benchmark made smaller squared errors.',
    'Switch to Volatility to compare forecast errors, or Allocation to vary trading costs. Each experiment shows the dates used and what is being held fixed.',
    'Use Export CSV to inspect the selected results. The paper gives model equations, data provenance and limitations.'
  ],'research.html'],
  method:['Check the method','Understand what the numbers include.',[
    'Check the snapshot date, sample length and whether the metric uses daily log or simple returns.',
    'Read the coverage and attribution definitions before comparing risk figures. A historical backtest cannot guarantee future coverage.',
    'For the assumptions behind the facility model, read Research notes at the bottom of Mining.'
  ],'method.html']
};
const dialog=document.createElement('dialog');
dialog.className='usage';
dialog.setAttribute('aria-labelledby','usageTitle');
dialog.innerHTML='<form method="dialog"><button aria-label="Close guide">Close ×</button></form><span class="kicker">Quick guide</span><h2 id="usageTitle">How to use</h2><nav aria-label="Guide topics"></nav><h3></h3><p></p><ol></ol><a class="primary"></a>';
document.body.append(dialog);
const names=['Market','Coins','Risk lab','Portfolio','Mining','Research','Method'];
for(const [i,key] of Object.keys(examples).entries()){
  const button=document.createElement('button');
  button.textContent=names[i];button.value=key;button.onclick=()=>select(key);
  dialog.querySelector('nav').append(button);
}
function select(key){
  const [title,goal,steps,url]=examples[key];
  for(const button of dialog.querySelectorAll('nav button'))button.setAttribute('aria-pressed',button.value===key);
  dialog.querySelector('h3').textContent=title;
  dialog.querySelector('p').textContent=goal;
  dialog.querySelector('ol').replaceChildren(...steps.map(step=>{const li=document.createElement('li');li.textContent=step;return li;}));
  const link=dialog.querySelector('a');
  link.href=url;
  const same=key===document.body.dataset.page;
  link.textContent=same?'Try it now →':'Open '+names[Object.keys(examples).indexOf(key)]+' →';
  link.onclick=same?e=>{e.preventDefault();dialog.close();}:null;
}
document.getElementById('how').onclick=()=>{select(document.body.dataset.page);dialog.showModal();};

if (document.querySelector('.manuscript')) window.dispatchEvent(new Event('dashboard-ready'));
