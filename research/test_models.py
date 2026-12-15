"""Numerical invariants, time isolation and frozen-sample regression checks."""
import json
import sys
from pathlib import Path
import numpy as np
import pytest

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build
import models


@pytest.fixture(scope='module')
def results():
    return build.compute()


def test_archived_inputs_have_contiguous_dates_and_valid_data():
    dates,p=build.panel()
    assert p.shape==(365,8) and np.isfinite(p).all() and np.all(p>0)
    assert dates[-1]=='2026-12-12'
    assert len(set(dates))==len(dates)


def test_forecast_is_not_changed_by_target_return():
    rng=np.random.default_rng(112)
    r=rng.normal(size=400)
    other=r.copy()
    other[220]=20
    for kind,par in [('EWMA',[.94]),('GARCH',[.1,.1,.8]),('EGARCH',[.01,.14,.9,-.05])]:
        a=models.variance_path(r,kind,par)
        b=models.variance_path(other,kind,par)
        np.testing.assert_allclose(a[:221],b[:221])
        assert b[221]>a[221]


def test_cost_regression_uses_only_known_returns():
    r=np.random.default_rng(18)
    price=1000*np.exp(np.cumsum(r.normal(0,.1,size=100)))
    cost=1000*np.exp(r.normal(0,.2,size=100))
    a=build.cost_signal(price,cost)
    price[75]*=2
    b=build.cost_signal(price,cost)
    np.testing.assert_allclose(a['model'][:27],b['model'][:27])
    assert a['actual'][26]!=b['actual'][26]
    assert a['model'][27]!=b['model'][27]


def test_mining_dates_missing_inputs_and_errors(results):
    m=results['mining']
    assert len(m['months'])==100
    assert m['days'][m['months'].index('2025-11')]==27
    assert m['months'][49]=='2022-02'
    for c in m['cases'].values():
        assert len(c['model'])==51 and (c['full']>c['cash']).all()
        assert np.isclose(c['r2'],1-(c['rmse']/c['base'])**2)
    blend=m['cases']['Blend 18%']
    assert round(blend['r2'],5)==-.04934
    assert np.isclose(blend['rate'][0],np.array([.5,.3,.2])@np.array(
        [m['cases'][x]['rate'][0] for x in ['Texas','Washington','New York']]))


def test_pca_orthogonal_and_complete(results):
    f=results['factors']
    np.testing.assert_allclose(f['axes'].T@f['axes'],np.eye(8),atol=1e-10)
    assert np.isclose(f['explained'].sum(),1)
    assert np.isclose(f['holdout'][-1],1)
    assert np.all(np.diff(f['explained'])<=0)


def test_allocation_constraints_and_fee_monotonicity(results):
    assert len(results['allocation'])==6
    dates,p=build.panel()
    returns=p[1:]/p[:-1]-1
    for item in results['allocation']:
        w=item['w']
        assert (w>=0).all() and np.isclose(w.sum(),1)
        if item['strategy']!='Risk parity':assert max(w)<=.450001
        assert all(a['ret']>=b['ret'] for a,b in zip(item['runs'],item['runs'][1:]))
        assert len(item['runs'][0]['wealth'])==121
        assert np.isclose(item['runs'][0]['wealth'][1],1+returns[244]@w)
        if item['strategy']=='Risk parity':
            contrib=w*(np.cov(returns[:244].T)@w)
            assert np.std(contrib)/np.mean(contrib)<.0001


def test_volatility_and_heston(results):
    for name,run in results['vol'].items():
        assert len(run['vol'])==365 and min(run['vol'])>0
        assert np.isfinite(run['qlike'])
    assert sum(results['vol']['GARCH']['params'][1:])<1
    s=results['heston']
    assert s['bands'].shape==(30,3) and np.all(np.diff(s['bands'],axis=1)>=0)
    assert np.isfinite(s['bands']).all() and np.min(s['bands'])>=-1


def test_evt_and_copula_probabilities(results):
    for case in results['tails']:
        assert case['u']<=case['var']<=case['es']
    for row in results['joint']:
        assert all(0<=row[k]<=row['p'] for k in ['student','normal'])


def test_filtered_states_are_causal_and_bounded():
    rng=np.random.default_rng(83)
    r=rng.normal(size=160)
    a=models.hmm(r,100)
    r[-10:]*=20
    b=models.hmm(r,100)
    assert np.all((a['prob']>=0)&(a['prob']<=1))
    np.testing.assert_allclose(a['prob'][:-10],b['prob'][:-10])


def test_browser_archive_and_rebuild_match(results):
    path=build.ROOT/'assets'/'findings.js'
    data=json.loads(path.read_text().split('export default ')[1].strip().rstrip(';'))
    for key,digest in data['inputs'].items():
        assert build.hashlib.sha256((build.HERE/key).read_bytes()).hexdigest()==digest
    for key in ['testDates','dates','assets']:
        assert data[key]==results[key]
    np.testing.assert_allclose(results['mining']['cases']['Blend 18%']['model'],
                               data['mining']['cases']['Blend 18%']['model'],atol=1e-7)
    for key in results['vol']:
        assert abs(results['vol'][key]['qlike']-data['vol'][key]['qlike'])<.002
