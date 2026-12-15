"""Pure model functions. Each fit receives only its estimation window."""
import numpy as np
from scipy.optimize import minimize
from scipy.special import softmax
from scipy.stats import genpareto, norm, t, kendalltau
from scipy.signal import lfilter


def variance_path(returns, model, params):
    """Daily log returns in percent. h[i] forecasts r[i], including h[n]."""
    r = np.asarray(returns, float)
    h0 = max(np.mean(r[:30]**2), 1e-9)
    if model == 'EWMA':
        decay, = params
        tail = lfilter([1-decay], [1,-decay], r*r, zi=[decay*h0])[0]
    elif model == 'GARCH':
        omega, alpha, beta = params
        tail = lfilter([1], [1,-beta], omega+alpha*r*r, zi=[beta*h0])[0]
    elif model == 'EGARCH':
        omega, alpha, beta, gamma = params
        logh = np.log(h0)
        tail = []
        for x in r:
            z = x*np.exp(-.5*logh)
            logh = min(12., max(-12., omega+beta*logh+alpha*(abs(z)-.7978845608)+gamma*z))
            tail.append(np.exp(logh))
    else:
        raise ValueError(model)
    return np.r_[h0, tail]


def fit_variance(r, model):
    if model == 'EWMA':
        return np.array([.94])
    is_garch = model == 'GARCH'
    def unpack(x):
        if is_garch:
            a,b,_ = softmax([x[1],x[2],0])*.999
            return np.array([np.exp(x[0]),a,b])
        return x
    def obj(x):
        h=variance_path(r,model,unpack(x))[30:-1]
        return np.mean(np.log(h)+r[30:]**2/h)
    start = [0,1,3] if is_garch else [.12,.2,.95,-.03]
    bounds = [(-9,5),(-6,9),(-6,9)] if is_garch else [(-2,3),(0,1.2),(0,.998),(-1,1)]
    result = minimize(obj,start,method='L-BFGS-B',bounds=bounds,options={'maxiter':160})
    if not result.success:
        raise ValueError(f'{model} failed: {result.message}')
    return unpack(result.x)


def forecast_panel(r, train):
    # Freeze GARCH parameters at the split. Update conditional states each day.
    result={}
    for model in ['Rolling 30','EWMA','GARCH','EGARCH']:
        if model=='Rolling 30':
            params=[]
            v=np.array([np.mean(r[i-30:i]**2) for i in range(train,len(r)+1)])
        else:
            params=fit_variance(r[:train],model)
            v=variance_path(r,model,params)[train:]
        hold=r[train:]
        result[model]=dict(params=list(params), qlike=np.mean(np.log(v[:-1])+hold**2/v[:-1]),
                           mse=np.mean((v[:-1]-hold**2)**2),next=np.sqrt(v[-1]*365),
                           vol=np.sqrt(v[:-1]*365), breach=np.mean(hold < norm.ppf(.05)*np.sqrt(v[:-1])))
    return result


def heston(r, seed=710, paths=8000, days=30):
    """Full-truncation Euler scenario. Use trailing realized variance as an observable proxy."""
    r=np.asarray(r)/100
    v=np.convolve(r*r,np.ones(14)/14,'valid')*365
    # AR(1) coefficients and instantaneous innovation scales are proxy estimates.
    b=np.clip(np.cov(v[:-1],v[1:],ddof=0)[0,1]/np.var(v[:-1]),0,.9999)
    theta=v.mean()
    k=365*(1-b)
    residual=(v[1:]-v[:-1]-k*(theta-v[:-1])/365)/np.sqrt(np.maximum(v[:-1],1e-6)/365)
    xi=residual.std()
    rho=np.clip(np.corrcoef(r[14:],residual)[0,1],-.98,.98)
    rng=np.random.default_rng(seed)
    state=np.full(paths,v[-1])
    logprice=np.zeros(paths)
    bands=[]
    for _ in range(days):
        a,z=rng.standard_normal((2,paths))
        vol=np.maximum(state,0)
        logprice+=-.5*vol/365+np.sqrt(vol/365)*a
        state+=k*(theta-vol)/365+xi*np.sqrt(vol/365)*(rho*a+np.sqrt(1-rho**2)*z)
        bands.append(np.quantile(np.expm1(logprice),[.05,.5,.95]))
    return dict(kappa=k,theta=theta,xi=xi,rho=rho,bands=np.array(bands),paths=paths)


def evt(train, test, threshold, confidence):
    losses=-train
    u=np.quantile(losses,threshold)
    exc=losses[losses>u]-u
    shape,_,scale=genpareto.fit(exc,floc=0)
    survival=(1-confidence)*len(losses)/len(exc)
    var=u+genpareto.isf(survival,shape,scale=scale)
    es=var+(scale+shape*(var-u))/(1-shape) if shape<1 else None
    historical=np.quantile(losses,confidence)
    return dict(threshold=threshold,confidence=confidence,u=u,n=len(exc),shape=shape,scale=scale,
                var=var,es=es,historical=historical,breaches=int(np.sum(-test>var)),
                histHits=int(np.sum(-test>historical)),expected=len(test)*(1-confidence))


def joint_risk(returns, ntrain, seed=482):
    """t-copula with prespecified five degrees of freedom vs Gaussian copula."""
    rng=np.random.default_rng(seed)
    tau=kendalltau(*returns[:ntrain,:2].T).statistic
    rho=np.sin(np.pi*tau/2)
    z=rng.multivariate_normal([0,0],[[1,rho],[rho,1]],size=100000)
    g=norm.cdf(z)
    student=t.cdf(z/np.sqrt(rng.chisquare(5,len(z))[:,None]/5),5)
    out=[]
    for p in [.01,.025,.05,.10]:
        cut=np.quantile(returns[:ntrain,:2],p,axis=0)
        out.append(dict(p=p,normal=np.mean((g<p).all(1)),student=np.mean((student<p).all(1)),
                        realized=np.mean((returns[ntrain:,:2]<cut).all(1)),rho=rho))
    return out


def hmm(r, train):
    """Two zero-mean Gaussian states. EM on prefix, then forward-only filtering."""
    p=np.array([[.95,.05],[.12,.88]])
    v=np.mean(r[:train]**2)*np.array([.35,2.0])
    prior=np.array([.5,.5])
    def forward(x):
        emission=np.exp(-x[:,None]**2/(2*v))/np.sqrt(2*np.pi*v)
        filtered=np.empty_like(emission)
        pred=prior
        scales=[]
        for i,lik in enumerate(emission):
            raw=pred*lik
            scales.append(raw.sum())
            filtered[i]=raw/scales[-1]
            pred=filtered[i]@p
        return filtered,emission,np.array(scales)
    for _ in range(65):
        f,l,scale=forward(r[:train])
        b=np.ones_like(f)
        for i in range(train-2,-1,-1):
            b[i]=p@(l[i+1]*b[i+1])/scale[i+1]
        g=f*b
        trans=p*(f[:-1].T@(l[1:]*b[1:]/scale[1:,None]))
        p=trans/trans.sum(1,keepdims=True)
        prior=g[0]/g[0].sum()
        v=np.maximum(g.T@(r[:train]**2)/g.sum(0),1e-6)
    f,_,_=forward(r)
    high=np.argmax(v)
    # One-step state probabilities precede the next observed return.
    forecast=(f[train-1:-1]@p)@v
    actual=r[train:]**2
    loss=np.mean(np.log(forecast)+actual/forecast)
    return dict(prob=f[train:,high],vol=np.sqrt(np.sort(v)*365),persistence=p[high,high],
                qlike=loss,next=np.sqrt(365*f[-1]@p@v))


def weights(x, strategy, cap=.45, view=.05):
    n=x.shape[1]
    equal=np.ones(n)/n
    cov=np.cov(x.T)*365
    mu=x.mean(0)*365
    if strategy=='Equal weight': return equal
    if strategy=='Risk parity':
        # Positive solution of the log-barrier risk-budget problem.
        res=minimize(lambda w:.5*w@cov@w-np.log(w).sum()/n, equal,
                     jac=lambda w:cov@w-1/(n*w),bounds=[(1e-8,None)]*n,tol=1e-11)
        if not res.success: raise ValueError(res.message)
        return res.x/res.x.sum()
    if strategy=='Black–Litterman':
        # Equal-weight implied prior, one BTC minus ETH view with 50% confidence.
        pi=3*cov@equal
        P=np.eye(n)[0]-np.eye(n)[1]
        tau_cov=.05*cov
        omega=P@tau_cov@P
        mu=pi+tau_cov@P*(view-P@pi)/(P@tau_cov@P+omega)
    def objective(w):
        risk=w@cov@w
        if strategy=='Min variance': return risk
        penalty=.5*np.sqrt(risk) if strategy=='Robust' else 0.
        return 1.5*risk-w@mu+penalty
    res=minimize(objective,equal,method='SLSQP',constraints={'type':'eq','fun':lambda w:w.sum()-1},
                 bounds=[(0,cap)]*n,tol=1e-11)
    if not res.success: raise ValueError(res.message)
    return res.x


def portfolios(x,train):
    fits=[]
    for strategy in ['Equal weight','Min variance','Markowitz','Black–Litterman','Robust','Risk parity']:
        w=weights(x[:train],strategy)
        test=x[train:]
        gross=test@w
        drift=(1+test)*w/(1+gross[:,None])
        turnover=np.abs(drift-w).sum(axis=1)*.5
        runs=[]
        for bps in [0,10,50]:
            net=(1+gross)*(1-turnover*bps/10000)-1
            wealth=np.r_[1,np.cumprod(1+net)]
            runs.append(dict(bps=bps,wealth=wealth,ret=wealth[-1]-1,vol=net.std(ddof=1)*np.sqrt(365),
                             dd=np.min(wealth/np.maximum.accumulate(wealth)-1),
                             es=-net[net<=np.quantile(net,.05)].mean()))
        fits.append(dict(strategy=strategy,w=w,runs=runs,turnover=turnover.sum()))
    return fits
