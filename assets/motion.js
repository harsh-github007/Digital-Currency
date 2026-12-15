// Reveal data along the time axis. The values, axes and hit targets never change.
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const running = new Map();
const enabled = () => !reduce.matches;
function syncMotion(){
  document.documentElement.classList.toggle('still',reduce.matches);
  if(!enabled()){
    for (const [chart,job] of running) {
      cancelAnimationFrame(job.frame);
      job.observer?.disconnect();
      running.delete(chart);
      chart.draw();
    }
  }
}
reduce.addEventListener('change',syncMotion);
syncMotion();

function cancel(chart){
  const job=running.get(chart);
  if(job){cancelAnimationFrame(job.frame);job.observer?.disconnect();running.delete(chart);}
}
function replay(chart){
  cancel(chart);
  if(!enabled() || !chart.canvas)return;
  const job={fraction:0,frame:0};
  running.set(chart,job);
  const duration = chart.canvas.id==='focus'?1460:940;
  function start(){
    const begin=performance.now();
    function tick(now){
      if(!chart.canvas||running.get(chart)!==job)return;
      const t=Math.min(1,Math.max(0,(now-begin)/duration));
      job.fraction=t*(2-t);
      if(t===1)running.delete(chart);
      chart.draw();
      if(t<1)job.frame=requestAnimationFrame(tick);
    }
    job.frame=requestAnimationFrame(tick);
  }
  if(!window.IntersectionObserver){start();return;}
  job.observer=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)){
      job.observer.disconnect();start();
    }
  });
  job.observer.observe(chart.canvas);
}

if(window.Chart) Chart.register({
  id:'trace',
  afterUpdate(chart,opts){
    if(chart.canvas.id==='pfChart' && opts.mode==='none')return cancel(chart);
    if(opts.mode!=='resize')replay(chart);
  },
  beforeDatasetsDraw(chart){
    const job=running.get(chart);
    if(!job)return;
    const {ctx,chartArea:a}=chart;
    ctx.save();ctx.beginPath();ctx.rect(a.left-6,a.top-8,a.width*job.fraction+6,a.height+16);ctx.clip();
  },
  afterDatasetsDraw(chart){
    const job=running.get(chart);
    if(!job)return;
    const {ctx,chartArea:a}=chart;
    ctx.restore();
    const line=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line');
    if(!line || !line.dataset?.interpolate || !line.data.length)return;
    const x=a.left+a.width*job.fraction;
    const point=line.dataset.interpolate({x},'x');
    if(!point || !Number.isFinite(point.y))return;
    ctx.save();ctx.fillStyle=line.dataset.options.borderColor;
    ctx.beginPath();ctx.arc(x,point.y,3.5,0,Math.PI*2);ctx.fill();ctx.restore();
  },
  beforeDestroy:cancel
});
