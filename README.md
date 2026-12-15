# Crypto Risk Monitor

[![Tests](https://github.com/harsh-github007/Digital-Currency/actions/workflows/tests.yml/badge.svg)](https://github.com/harsh-github007/Digital-Currency/actions/workflows/tests.yml)

Crypto Risk Monitor tests how much a portfolio could lose on a bad day, which assets account for that loss, and how often historical risk forecasts missed their thresholds. A separate research section examines Bitcoin mining economics and compares six groups of models on archived data.

[Open dashboard](https://harsh-github007.github.io/Digital-Currency/) · [Research paper (PDF)](research/crypto-risk-paper.pdf) · [Springer LaTeX source](research/crypto-risk-paper.tex) · [Reproduce the research](research/README.md)

**Main finding.** The central production-cost signal generated 4.93% more squared forecast error than an expanding average over 51 monthly predictions. All seven cost specifications trailed that benchmark. The bootstrap interval spans zero. Mining costs help estimate operating thresholds, while the evidence for a return forecast remains weak.

![Market overview and Bitcoin closing prices](assets/screenshot.png)

## Start locally

Run this command from the project root with Python 3.9 or later.

```sh
python3 scripts/preview.py
```

Open [the dashboard](http://127.0.0.1:8174/). The preview binds to loopback and exposes only the dashboard files. Charts use a bundled [Chart.js](assets/vendor/chart.js-LICENSE.md) build. No build step or API key is required. Stop the server with Ctrl+C.

## How to use

Every page has a **How to use** guide. The dashboard uses navy for the main series, teal for gains and crimson for losses. The drawings and chart reveals finish automatically and respect the reduced-motion setting on your device.

| Page | Try this | What to look for |
|---|---|---|
| [Market](index.html) | Select 7D, then search for BTC | Saved close and date versus the current quote |
| [Coins](coin.html) | Select an asset and switch from 7 days to the longest available window | Dates of the biggest fall and the change in rolling volatility |
| [Risk lab](risk.html) | Select BTC, 90 days and 95%. Switch to 99% and export both runs | Number and size of losses above the prior forecast |
| [Portfolio](portfolio.html) | Save a 60% BTC / 40% ETH baseline, then select **Build from VaR** | Which holdings drive expected shortfall and how much the tail changes |
| [Mining](mining.html) | Compare Base case with Power shock. Change one tariff and reset | The drawing highlights which sites run. Compare daily savings with annual profit after equipment costs |
| [Research](research.html) | Change electricity assumptions, compare volatility models or vary transaction costs | Out-of-sample scores, illustrated scenarios, sensitivity and CSV exports |
| [Paper](paper.html) | Review the forecast timeline and equations, then open the Springer-formatted PDF | Data attribution, identification limits and interpretation |
| [Method](method.html) | Check the definitions before comparing two figures | Data dates, signs, volatility, credit for gains and sample limitations |

## Research results

![Cost model compared with BTC prices and holdout scores](assets/screenshot-research.png)

The research archive uses three date ranges. It stays fixed when background market quotes refresh. Follow the [reproduction guide](research/README.md) to rebuild the archived exhibits from the included data. The research page displays computed estimates and allows you to switch between predefined experiments. The interactive mining simulator runs directly in the browser.

| Research view | Method | What the sample shows |
|---|---|---|
| [Production costs](research.html#mining) | Modeled power, hardware, fees and difficulty, then expanding regression | The baseline RMSE was 15.83% versus 15.45% for the historical mean over February 2022 to April 2026. |
| [Volatility](research.html#vol) | Rolling variance, EWMA, GARCH, EGARCH and a separate Heston simulation | EWMA scored the lowest QLIKE of the four variance forecasts on the year ending May 23, 2026. |
| [Tail risk](research.html#tail) | Generalized Pareto tail fits, Gaussian and Student t copulas | The 95th-percentile fit estimated 99% daily BTC VaR at 10.09%. Only one test loss crossed it. |
| [Regimes](research.html#regimes) | Two-state Gaussian hidden Markov model and retrospective break detection | Estimated annualized volatility differed sharply across states. Break dates use later observations. |
| [Market factors](research.html#factors) | PCA, factor scores and a correlation network | One training direction captured 83.07% of the standardized squared projections in the 120-day test. |
| [Allocation](research.html#allocation) | Equal weight, minimum variance, Markowitz, Black–Litterman, robust allocation and risk parity | At 10 bp the minimum-variance strategy reduced volatility but lost more than equal weights in the 120-day test. |

![Interactive correlation network of the eight-asset sample](assets/screenshot-network.png)

The [archived inputs](research/README.md) include transformed [Coin Metrics Community Data](https://github.com/coinmetrics/data#license) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), [Blockchain.com difficulty](https://www.blockchain.com/explorer/charts/difficulty), [EIA industrial electricity prices](https://www.eia.gov/opendata/browser/electricity/retail-sales) and the project’s saved market history. The software license is separate from third-party data rights.

## Check a historical VaR forecast

The December 14, 2026 snapshot ends on December 13 after excluding the unfinished UTC day. A 90-return lookback leaves 274 one-day forecasts, with 19 strict losses above the 95% threshold versus 13.7 expected. The sample will change when the data files change.

![Rolling historical VaR and realized losses](assets/screenshot-risk.png)

For each test date, the forecast uses only earlier returns. The [Kupiec coverage statistic](https://fraser.stlouisfed.org/files/docs/publications/bog_feds/feds_1995-024.pdf) compares the observed breach frequency with the nominal probability. The model uses the binomial log likelihood with zero-count terms set to zero. Small samples and clustered exceptions limit interpretation. The CSV contains the date, window, confidence, realized loss, forecast and breach flag. Losses are fractions of exposure.

## Build a portfolio from a loss budget

1. Open **Portfolio** and select **60% BTC / 40% ETH**. Leave the starting investment at $10,000 and VaR confidence at 95%.
2. Select **Save mix as baseline**. This holds the original weights and reserve for comparison until you reload the page. Without a saved baseline, the benchmark is Bitcoin.
3. Enter $300 as the one-day loss budget and select **Build from VaR**. Open **Starting dollar amounts** to inspect each holding.
4. Move the cash slider to test another reserve. The comparison uses identical dates, starting investment and confidence for both mixes. Reapply **Build from VaR** whenever you want to fit the current inputs again.

### Worked example

The December 14, 2026 snapshot contains 364 shared daily returns from closes spanning December 14, 2025 through December 13, 2026. The daily snapshot changes over time, so later runs will produce different results.

| Measure | Original mix | After sizing |
|---|---:|---:|
| Bitcoin | $6,000 | $4,338 |
| Ethereum | $4,000 | $2,892 |
| Cash | $0 | $2,770 |
| One-day historical VaR at 95% | $414.69 | $299.82 |
| Expected shortfall at 95% | $655.93 | $474.24 |
| Days with losses above $300 | 33 | 18 |
| Maximum drawdown | −57.2% | −44.5% |

**Why did losses still exceed $300?** VaR estimates a quantile. Extreme losses can exceed it. The reserve was sized and assessed on the same observations. Use **Risk lab** to evaluate rolling forecasts made from prior returns.

### Calculation details

The model preserves the relative crypto weights. With a positive fully invested dollar VaR, it divides the budget by that VaR and caps the invested fraction at 100%. It rounds the remaining cash fraction up to the nearest 0.1 percentage point. A zero or negative VaR requires no reserve under this rule. Cash earns zero. The risk-free rate affects only Sharpe and Sortino.

The sketch shows normalized weights. For three or more assets it groups all holdings except the largest under **Other**. The loss breakdown still lists every selected asset. This page uses the saved market and history files together, so refreshing live quotes cannot change a preset mid-analysis. Select 95%, 97.5% or 99% confidence. The calculation linearly interpolates the lower quantile of shared daily simple returns and includes every date at or below it, including ties. Each component is the average negative weighted coin return on those same dates. Components sum to portfolio expected shortfall before display rounding.

Dollar losses use a fixed starting notional. The wealth chart compounds daily. Presets use end-of-sample membership and rankings, omit transaction costs and are retrospective comparisons. The portfolio requires at least 30 consecutive returns. The CSV reports dates in UTC and dollar components to six decimals.

![Portfolio comparison after fitting the 95% historical VaR budget](assets/screenshot-portfolio.png)

## Mining economics

![Two facilities responding to the same Bitcoin reference price](assets/screenshot-mining.png)

The five annual columns compare new equipment vintages. The one-year simulation instead keeps the installed hardware fixed. Power rates trend separately at the two sites. The energy-weighted blend divides total spend by total kWh. The unweighted midpoint gives both sites equal influence. Both are hypothetical.

Daily energy in kWh equals 24 × TH/s × J/TH × uptime × facility power multiplier ÷ 1,000. Expected BTC per day equals daily hashes divided by approximately difficulty × 2³², multiplied by the block subsidy plus fees after pool charges. Cash cost includes avoidable expenses. Full cost adds annualized equipment recovery.

With the saved price of $47,602.10 the base scenario runs Site A and pauses Site B. The switch saves about $1.15 per day compared with running both sites. Accounting for a separate fixed capital charge can still leave a loss. These costs do not determine the intrinsic price of BTC.

Each paired path uses identical shocks for both policies. The simulator uses seed 1729. Log power deviations mean-revert around regional trends with correlated BTC shocks. Difficulty has its own volatility and optional feedback from prior mining margins. A sensitivity table isolates the impact of a 1% rise in each of price, power and difficulty on discounted net income and the benefit of pausing. Monthly production decisions use information available at the start of that month. Equipment recovery continues while idle. Run **Export paths** to inspect 2,500 paired outcomes with their inputs. **Export costs** records the five vintages, including both cost measures and power aggregation.

Read the [Cambridge electricity methodology](https://ccaf.io/cbnsi/cbeci/methodology), the [difficulty calculation](https://en.bitcoin.it/wiki/Difficulty) and [Yaish and Zohar on mining options](https://arxiv.org/abs/2002.11064) for background. This implementation is an illustrative physical scenario model. It assumes instantaneous switching and omits taxes, pool payout variance, restart costs and the feedback between profitability and network difficulty.

## Data and conventions

- The market and coin pages try [CoinPaprika](https://coinpaprika.com/) every two minutes while visible. A status label distinguishes saved, live and stale quotes. Asset logos can require internet access.
- [The snapshot script](scripts/snapshot.py) collects prices from Kraken with Coinbase and Binance.US as fallbacks. Binance.US prices use USDT as a dollar proxy. Existing files in [data](data/) are raw inputs. The browser excludes the snapshot date and trims histories at the most recent missing day. New snapshots filter out the open day at collection.
- Seven-day charts use eight consecutive daily prices for the asset itself. The displayed 7d return uses the same endpoints. When exchange history is missing, the snapshot and browser can use [CoinPaprika historical ticks](https://docs.coinpaprika.com/api-reference/tickers/get-historical-ticks-for-a-specific-coin) by exact asset ID. The short series can support a chart without qualifying for full-year risk. Hover over a line for its source and dates. Missing observations are labeled explicitly.
- The top 30 includes stablecoins for market totals and peg monitoring. USDT, USDC, USDS, USDe and DAI are identified by CoinPaprika ID even during a depeg. Review new entrants and update both `USD_PEGS` sets in `assets/sources.js` and `scripts/snapshot.py`. Unlisted stablecoins can enter risk comparisons.
- On **Coins**, select a listed stablecoin to compare its quote with $1. The largest absolute gap, count and longest consecutive run outside $0.99–$1.01 use completed USD closes within the selected window. The boundaries count as inside. These measures omit intraday moves and are unavailable for USDT-quoted history.
- Cross-sectional risk requires at least 360 consecutive closes and excludes tokens classified as stable or wrapped. The available universe and end-of-period ranks introduce selection bias.
- Coin volatility uses log returns with sample standard deviation scaled by √365. A rolling value needs a full window of valid prices. The portfolio uses daily simple returns. Drawdown measures the decline from a running high.
- Beta and correlation use the same one-day intervals for both coins. A missing or invalid close excludes both adjacent returns. The count gives the number of valid pairs.
- Sharpe uses mean daily excess return divided by sample standard deviation, scaled by √365. Sortino divides by the root mean square of negative excess returns including zeros. The annual risk-free rate is divided by 365.
- [Market statistics](assets/metrics.js), [forecast and production models](assets/research.js), [browser data feeds](assets/sources.js), [Power BI materials](powerbi/) and [tests](tests/) are separate. The existing [snapshot workflow](.github/workflows/snapshot.yml) and [publishing workflow](.github/workflows/pages.yml) run on GitHub. The local preview does not trigger them.

## Verification

```sh
npm test
python3 -m pytest tests
python3 scripts/mining_baseline.py --json
```

For the full research build, use Python 3.12 in an isolated environment with the pinned dependencies.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r research/requirements.txt pytest
npm run research
npm run test:research
```

The Node test suite uses Python 3 for a cross-check of all five mining vintages. The Python snapshot tests require pytest. The baseline script uses only the standard library. The tests cover date handling, look-ahead, tail ties, loss attribution, equipment charges, zero-volatility paths and the effect of pausing.

For research use only. Past outcomes and hypothetical scenarios cannot predict future losses.
