# Reproducing the crypto risk studies

This directory belongs to [Crypto Risk Monitor](../README.md). It holds three frozen input files. The daily market job leaves them untouched. Read the [research paper](../paper.html) or open the dashboard’s Research tab for the specification and the results.

## Rebuild the research archive

Use Python 3.12. Run from the repository root.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r research/requirements.txt pytest
python research/build.py
python -m pytest -q tests research/test_models.py
npm test
python scripts/preview.py
```

The build reads local CSV and JSON files, then replaces [the browser estimates](../assets/findings.js). It records SHA-256 hashes of the three inputs. No external API or data refresh is needed. The fixed paper and README describe the shipped snapshot. Recalculate and review their text before changing the data or specifications.

| Input | Source | Processing |
|---|---|---|
| [bitcoin.csv](bitcoin.csv) | [Coin Metrics BTC](https://github.com/coinmetrics/data/blob/master/csv/btc.csv) and [Blockchain.com network difficulty](https://www.blockchain.com/explorer/charts/difficulty) | 4,161 UTC observations, January 1, 2015 through May 23, 2026. Keep price, blocks, native issuance and fees. Round prices to six decimals, native amounts to eight, difficulty to three. Three missing difficulty days are blank. |
| [power.csv](power.csv) | [EIA retail sales](https://www.eia.gov/opendata/browser/electricity/retail-sales) | 137 months from January 2015 through May 2026. State industrial retail prices in cents per kWh, with a three-month lag at model time. |
| [panel.json](panel.json) | The December 13, 2026 [history snapshot](../data/history.json) | Eight selected liquid assets, shared closes only, 365 prices including the initial level. See the source field in the JSON for the provider of each series. |

### Attribution and use

The BTC price, fee, issuance and block data are selected and transformed from **Coin Metrics Community Data** by [Coin Metrics](https://github.com/coinmetrics/data#license), licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Retain credit and the noncommercial restriction for these data and adaptations. The repository’s software license does not grant commercial rights to third-party data. Difficulty is credited to Blockchain.com. Power prices are credited to the U.S. Energy Information Administration. The three-region mix and hardware trends are illustrative.

### Optional source reconstruction

The saved inputs suffice for reproduction. For a future refresh, supply these raw files to `python research/prepare.py /path/to/downloads`. Check for provider schema changes, coverage and revisions before relying on refreshed results.

- `btc-network.csv` from the [Coin Metrics CSV](https://raw.githubusercontent.com/coinmetrics/data/master/csv/btc.csv). The selected source fields are time, PriceUSD, BlkCnt, IssTotNtv and FeeTotNtv.
- `network-difficulty.json` from the [unsampled Blockchain.com chart](https://api.blockchain.info/charts/difficulty?timespan=all&format=json&sampled=false). Timestamps are Unix seconds.
- `eia-regional.json` from the [EIA API](https://www.eia.gov/opendata/documentation.php) route `electricity/retail-sales/data/`. Request monthly frequency, price, sectorid IND, stateid TX, WA and NY, start 2015-01, end 2026-05, limit 5000. Keep API credentials outside the repository.
- `python research/freeze.py` creates a new eight-asset panel using the working market snapshot. Running this on later dates changes the study. The archive tests intentionally check the original dates.

### Experiments and checks

[models.py](models.py) contains the time-series and allocation estimators. [build.py](build.py) fixes sample boundaries, collects scores and generates the chart data. [test_models.py](test_models.py) checks causal forecast construction, PCA, constrained allocations, cost monotonicity, frozen results and input hashes. [Browser tests of the mining model](../tests/research.test.mjs) also compare the baseline with a separate [Python implementation](../scripts/mining_baseline.py).

| Experiment | Estimation | Evaluation |
|---|---|---|
| Mining cost spread | Expanding OLS, initial 48 monthly pairs | 51 future monthly log returns against expanding mean and zero, six-month block bootstrap of squared error differences |
| Volatility | 1,095 BTC log returns in percentage points | 365 one-day predictions scored by QLIKE, variance MSE and normal breach rates |
| Heston illustration | 14-day variance proxy and moment estimates | 8,000 simulated 30-day paths, seed 710. These are scenarios. |
| Tail risk | Generalized Pareto fits on three training thresholds | Three confidence levels and empirical VaR on the last 365 days |
| Joint risk | Train BTC and ETH dependence with Kendall’s tau | 100,000 Gaussian and Student t pairs, seed 482. Compare with 120 realized returns. |
| Regimes | Two-state Gaussian HMM, 65 EM steps | Filtered probabilities and prior-day state forecasts. Retrospective breaks are kept separate. |
| PCA and allocation | Common 244-day training matrix | 120 returns after the split, fixed eigenvectors and target weights. Compare 0, 10 and 50 bp turnover costs. |

The simulated two-site operating model is separate from the three-state historical cost test. Its monthly log-power deviation follows an exact OU transition with mean correction. Difficulty has independent shocks and optional lagged profitability feedback. The seed is 1729 for 2,500 matched paths. A scenario change reruns the same innovations. The paper gives the assumptions and the controls let you inspect responses. The fitted market studies recompute only when the Python build runs.

## Research paper

The [PDF](crypto-risk-paper.pdf) is an anonymous working paper using the Springer Nature journal class with numbered references. It has no publication or acceptance status. The [LaTeX source](crypto-risk-paper.tex) includes the bibliography. The [web reader](../paper.html) links sections to interactive experiments.

Rebuild from the project root with Tectonic. The first run may download TeX packages and fonts.

```sh
cd research
tectonic crypto-risk-paper.tex
```
