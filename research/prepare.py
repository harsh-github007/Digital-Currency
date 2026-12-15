"""Build the compact research snapshot from provider downloads. No credentials stored."""
import csv
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent


def prepare(src):
    network = json.loads((src / 'network-difficulty.json').read_text())['values']
    difficulty = {datetime.fromtimestamp(x['x'], timezone.utc).date().isoformat(): x['y'] for x in network}
    power = defaultdict(dict)
    for row in json.loads((src / 'eia-regional.json').read_text())['response']['data']:
        assert row['sectorid'] == 'IND' and row['price-units'] == 'cents per kilowatt-hour'
        power[row['period']][row['stateid']] = float(row['price'])
    with (HERE / 'power.csv').open('w', newline='') as out:
        w = csv.writer(out, lineterminator='\n')
        w.writerow(['month','TX','WA','NY'])
        for m in sorted(power):
            w.writerow([m, *[power[m][k] for k in ('TX','WA','NY')]])
    with (src / 'btc-network.csv').open() as raw, (HERE / 'bitcoin.csv').open('w', newline='') as out:
        w = csv.writer(out, lineterminator='\n')
        w.writerow(['date','usd','blocks','issuance_btc','fees_btc','difficulty'])
        for row in csv.DictReader(raw):
            day = row['time']
            if '2015-01-01' <= day <= '2026-05-23':
                w.writerow([day,round(float(row['PriceUSD']),6),int(row['BlkCnt']),
                            round(float(row['IssTotNtv']),8),round(float(row['FeeTotNtv']),8),
                            round(difficulty[day],3) if day in difficulty else ""])
    for name in ['btc-network.csv','network-difficulty.json','eia-regional.json']:
        print(name,hashlib.sha256((src/name).read_bytes()).hexdigest())


if __name__ == '__main__':
    prepare(Path(sys.argv[1]))
