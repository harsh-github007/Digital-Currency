"""Offline, reproducible build of the frozen research exhibits."""
import csv
from datetime import date, timedelta
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import numpy as np
from models import forecast_panel, heston, hmm, evt, joint_risk, portfolios

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
ASSETS=['BTC','ETH','SOL','XRP','BNB','LINK','ADA','DOGE']


def panel():
    snapshot=json.loads((HERE/'panel.json').read_text())
    dates=snapshot['dates']
    assert all((date.fromisoformat(b)-date.fromisoformat(a)).days==1 for a,b in zip(dates,dates[1:]))
    return dates,np.array([snapshot['prices'][k] for k in ASSETS]).T


def factors(x,train):
    m=x[:train].mean(0)
    sd=x[:train].std(0,ddof=1)
    z=(x-m)/sd
    corr=np.corrcoef(z[:train].T)
    eig,axes=np.linalg.eigh(corr)
    eig,axes=eig[::-1],axes[:,::-1]
    axes*=np.where(axes[0]>=0,1,-1)
    scores=z[train:]@axes
    return dict(corr=corr,explained=eig/eig.sum(),axes=axes,scores=scores[:,:3],
                holdout=np.cumsum((scores**2).sum(0))/(scores**2).sum())


def cost_signal(price,cost,train=48):
    """At origin i use pairs through (x[i-1], return[i]), never the next return."""
    s=np.log(price/cost)
    y=np.diff(np.log(price))
    model=[]; benchmark=[]
    for i in range(train,len(y)):
        x=np.column_stack((np.ones(i),s[:i]))
        coef=np.linalg.lstsq(x,y[:i],rcond=None)[0]
        model.append(coef[0]+coef[1]*s[i])
        benchmark.append(y[:i].mean())
    actual=y[train:]
    mse=lambda f: np.mean((actual-f)**2)
    # Paired circular block bootstrap on the fixed forecast errors.
    rng=np.random.default_rng(209)
    n=len(actual)
    delta=(actual-model)**2-(actual-benchmark)**2
    idx=(rng.integers(n,size=(3000,(n+5)//6,1))+np.arange(6))%n
    ci=np.quantile(delta[idx.reshape(3000,-1)[:,:n]].mean(1),[.025,.975])
    return dict(r2=1-mse(model)/mse(benchmark),model=np.array(model),benchmark=np.array(benchmark),
                actual=actual,rmse=np.sqrt(mse(model)),base=np.sqrt(mse(benchmark)),
                zero=np.sqrt(mse(0)),interval=ci)


def mining(rows):
    # Only complete calendar months. Three months' publication lag for retail tariffs.
    power={r['month']:np.array([float(r[k]) for k in ['TX','WA','NY']]) for r in
           csv.DictReader((HERE/'power.csv').read_text().splitlines())}
    groups=defaultdict(list)
    for r in rows:
        if '2018-01'<=r['date'][:7]<='2026-04': groups[r['date'][:7]].append(r)
    months=list(groups)
    prices=[];output=[];rates=[];difficulty=[];fees=[];days=[]
    for month,group in groups.items():
        prices.append(float(group[-1]['usd']))
        lag=(date.fromisoformat(month+'-01')-timedelta(days=75)).isoformat()[:7]
        rates.append(power[lag])
        valid=[r for r in group if r['difficulty']]
        days.append(len(valid))
        d=np.array([float(r['difficulty']) for r in valid])
        difficulty.append(d.mean()/1e12)
        reward=np.array([(float(r['issuance_btc'])+float(r['fees_btc']))/int(r['blocks']) for r in valid])
        fees.append(sum(float(r['fees_btc']) for r in valid)/sum(int(r['blocks']) for r in valid))
        output.append(np.mean(86400*1e12*.98*reward/(d*2**32)))
    rates=np.array(rates)
    prices=np.array(prices)
    yr=np.arange(len(months))/12
    cases={}
    tariffs={'Blend':rates@[.5,.3,.2],'Texas':rates[:,0],'Washington':rates[:,1],
             'New York':rates[:,2],'Median':np.median(rates,axis=1)}
    for name,rate in tariffs.items():
        for decline in ([.12,.18,.24] if name=='Blend' else [.18]):
            joules=90*(1-decline)**yr
            power_usd=24*joules*1.12/1000*rate/100
            capital=35*.90**yr*.08/(1-1.08**-3)/365
            cash=(power_usd+.001)/output
            full=cash+capital/output
            label=f'{name} {decline:.0%}' if name=='Blend' else name
            cases[label]=dict(cash=cash,full=full,rate=rate,**cost_signal(prices,full))
    return dict(months=months,prices=prices,cases=cases,difficulty=difficulty,fees=fees,days=days,output=output)


def change_points(r,lookback=30):
    # Retrospective binary segmentation with a BIC-style penalty.
    def cost(a):
        return len(a)*np.log(max(1e-10,np.mean(a*a)))
    def split(left,right):
        a=r[left:right]
        if len(a)<2*lookback:return []
        scores=[cost(a)-cost(a[:i])-cost(a[i:]) for i in range(lookback,len(a)-lookback+1)]
        cut=int(np.argmax(scores))+lookback+left
        if max(scores)<3*np.log(len(r)):return []
        return split(left,cut)+[cut]+split(cut,right)
    return split(0,len(r))


def compute():
    rows=list(csv.DictReader((HERE/'bitcoin.csv').read_text().splitlines()))
    dates=[r['date'] for r in rows]
    assert all(date.fromisoformat(dates[0])+timedelta(days=i)==date.fromisoformat(d) for i,d in enumerate(dates))
    prices=np.array([float(r['usd']) for r in rows])
    daily=100*np.diff(np.log(prices))
    # A common 365-day test and a three-year contiguous calibration window.
    r=daily[-1460:]
    train=1095
    vol=forecast_panel(r,train)
    regime=hmm(r,train)
    losses=np.expm1(daily/100)
    tails=[evt(losses[:-365],losses[-365:],u,c) for u in [.9,.95,.975] for c in [.99,.995,.999]]
    dt,ps=panel()
    x=ps[1:]/ps[:-1]-1
    split=len(x)-120
    assert split>=180
    models=dict(vol=vol,regime=regime,heston=heston(r),testDates=dates[-365:],testR=r[-365:],
                trainDates=[dates[-1460],dates[-366]],tails=tails,tailN=len(losses)-365,
                tailSample=sorted(-losses[:-365])[-400:],breaks=change_points(r[-365:]),
                assets=ASSETS,dates=dt[split:],panelStart=dt[0],ntrain=split,
                factors=factors(x,split),joint=joint_risk(x,split),allocation=portfolios(x,split),
                mining=mining(rows))
    return models


def clean(value):
    if isinstance(value,dict):return {k:clean(v) for k,v in value.items()}
    if isinstance(value,(list,tuple,np.ndarray)):return [clean(v) for v in value]
    if isinstance(value,(float,np.floating)):return round(float(value),10)
    if isinstance(value,np.integer):return int(value)
    return value


if __name__=='__main__':
    data=clean(compute())
    data["inputs"]={f:hashlib.sha256((HERE/f).read_bytes()).hexdigest() for f in ['bitcoin.csv','panel.json','power.csv']}
    text=json.dumps(data,allow_nan=False,separators=(',',':'))
    (ROOT/'assets'/'findings.js').write_text('// Generated by research/build.py. Do not edit by hand.\nexport default '+text+';\n')
    print('Research snapshot',len(text),'bytes')
    for k,v in data['vol'].items(): print(k,v['qlike'],v['next'])
    for k,v in data['mining']['cases'].items():print(k,v['r2'],v['interval'])
