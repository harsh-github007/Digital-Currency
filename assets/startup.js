// Independent of the module graph, so failed imports can still offer recovery.
(() => {
  const notice = document.createElement('div');
  notice.className = 'startup-notice wrap';
  notice.hidden = true;
  notice.setAttribute('role','alert');
  notice.innerHTML = '<span>Controls are taking longer than expected to load.</span><button type="button">Retry loading</button>';
  document.querySelector('main').before(notice);
  const key = 'retry:' + location.pathname;
  const inputs = [...document.querySelectorAll('#pfAmount,#pfBudget,#pfLevel,#pfCash,#pfRf')];
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    if (saved) for (const el of inputs) if (typeof saved[el.id] === 'string') el.value = saved[el.id];
  } catch {}
  notice.querySelector('button').onclick = () => {
    try {
      sessionStorage.setItem(key,JSON.stringify(Object.fromEntries(inputs.map(el=>[el.id,el.value]))));
    } catch {}
    location.reload();
  };
  const timer = setTimeout(()=>{notice.hidden=false;},6000);
  function fail(){
    clearTimeout(timer);
    notice.firstChild.textContent = 'The dashboard could not finish loading. Retry to restore the controls.';
    notice.hidden=false;
  }
  function scriptError(e){
    if(e.target instanceof HTMLScriptElement && e.target.type==='module') fail();
  }
  window.addEventListener('error',scriptError,true);
  window.addEventListener('dashboard-failed',fail);
  window.addEventListener('dashboard-ready',()=>{
    clearTimeout(timer);
    window.removeEventListener('error',scriptError,true);
    window.removeEventListener('dashboard-failed',fail);
    notice.remove();
  },{once:true});
})();
