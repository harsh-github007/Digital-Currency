"""Freeze the common historical price matrix separately from the rotating site feed."""
from pathlib import Path
import json
HERE=Path(__file__).resolve().parent
s=json.loads((HERE.parent/'data/history.json').read_text())
assets=['BTC','ETH','SOL','XRP','BNB','LINK','ADA','DOGE']
by_asset={v['symbol']:v for v in s['coins'].values() if v['symbol'] in assets}
dates=sorted(set.intersection(*(set(v['t']) for v in by_asset.values())))
dates=[d for d in dates if d<s['generated'][:10]]
prices={}
for a in assets:
    source=by_asset[a]
    lookup=dict(zip(source['t'],source['p']))
    prices[a]=[lookup[d] for d in dates]
out=dict(generated=s['generated'],dates=dates,prices=prices,sources={a:v['source'] for a,v in by_asset.items()})
(HERE/'panel.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
