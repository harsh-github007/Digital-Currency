"""Independent replication of the five default mining vintages."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COLUMNS = ['Vintage', 'Full cost $/BTC', 'Cash $/BTC', 'Power ¢/kWh', 'Sites on', 'Pause gain $/day', 'BTC close $']


def calculate():
    history = json.loads((ROOT / "data/history.json").read_text())
    btc = history["coins"]["btc-bitcoin"]
    spot = next(price for date, price in reversed(list(zip(btc["t"], btc["p"])))
                if date < history["generated"][:10])
    # TH/s, J/TH, facility power multiplier, uptime, $/kWh, tariff growth, $ per TH/s
    sites = [(100, 18, 1.10, .95, .045, .06, 14),
             (60, 24, 1.18, .90, .075, -.04, 11)]
    rows = []
    for t in range(5):
        difficulty = 100e12 * 1.12**t
        subsidy = 3.125 if t < 2 else 1.5625
        energy = bill = cash = capital = output = gain = 0
        active = 0
        rates = []
        for speed, joules, pue, uptime, tariff, growth, price in sites:
            rate = tariff * (1 + growth)**t
            rates.append(rate)
            kwh = 24 * speed * joules * .92**t * pue * uptime / 1000
            mined = speed * 1e12 * 86400 * uptime * (subsidy + .15) * .98 / (difficulty * 2**32)
            avoidable = kwh * rate + .001 * speed  # daily non-power cost per TH/s
            capex = speed * price * .90**t
            capital += capex * .08 / (1 - 1.08**-3) / 365
            energy += kwh
            bill += kwh * rate
            cash += avoidable
            output += mined
            active += int(spot * mined >= avoidable)
            gain += max(0, avoidable - spot * mined)
        assert min(rates) <= bill / energy <= max(rates) and capital > 0
        # Unit costs use both sites running. Dispatch is a separate comparison.
        rows.append((f"Year {t+1}", (cash+capital)/output, cash/output,
                     100*bill/energy, active, gain, spot))
    return rows


if __name__ == "__main__":
    import math
    rows = calculate()
    if not rows or any(len(row) != len(COLUMNS) or
                       not all(math.isfinite(v) for v in row[1:]) for row in rows):
        raise ValueError("Expected a non-empty table of finite results")
    if "--json" in sys.argv:
        print(json.dumps(dict(columns=COLUMNS, rows=rows), allow_nan=False))
    else:
        print(" | ".join(COLUMNS))
        for label, *values in rows:
            print(" | ".join([label] + [f"{v:,.5f}".rstrip("0").rstrip(".") for v in values]))
