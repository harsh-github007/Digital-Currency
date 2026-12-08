# Crypto Risk Monitor

[![Tests](https://github.com/harsh-github007/Digital-Currency/actions/workflows/tests.yml/badge.svg)](https://github.com/harsh-github007/Digital-Currency/actions/workflows/tests.yml)

A risk dashboard for the 30 largest cryptocurrencies by market value. It shows live prices and measures each coin over the past year the way a risk desk would: volatility, worst drawdown, Value at Risk, expected shortfall, Sharpe and Sortino ratios, and how the coins move together. A portfolio builder shows what mixing coins does to risk.

**Live site:** https://harsh-github007.github.io/Digital-Currency/

![Market overview with live prices and summary figures](assets/screenshot.png)

## Pages

| Page | What it shows |
|---|---|
| [Market](index.html) | Market summary and the top 30 table. Select a coin to open its detail page |
| [Coin detail](coin.html) | Price and volume, 30-day rolling volatility, and the coin's risk figures. Pick any coin from the list |
| [Risk](risk.html) | Risk table for every coin with a full year of prices, risk against return, and the correlation grid |
| [Portfolio](portfolio.html) | Portfolio builder with presets, custom weights, dollar VaR and the diversification benefit |
| [Method](method.html) | How each measure is calculated, the data sources and what is left out |

## In one minute

| Question | Where to look | What it tells you |
|---|---|---|
| How much does a coin swing? | Volatility, rolling volatility chart | A typical year's range, and whether risk is rising or falling now |
| How bad can one day get? | 1-day VaR and expected shortfall | The loss beaten on only 1 day in 20, and the average loss on those days |
| Was the risk worth it? | Sharpe and Sortino ratios | Return per unit of risk; Sortino counts only the downside swings |
| Does owning several coins help? | Correlation grid, portfolio builder | How much volatility a mix removes compared with its parts |

## What it shows

- **Market summary:** total market value of the top 30, 24-hour volume, Bitcoin's share, and how many coins rose or fell.
- **Top 30 table (Exhibit 1, Market page):**
  - Price, 24-hour, 7-day and 30-day changes, market value, distance below the all-time high, and a 7-day sparkline.
  - Sortable and searchable, with an option to hide stablecoins and wrapped tokens.
- **Coin detail (Exhibits 2 and 3, Coin detail page):**
  - A 30-day, 90-day or 1-year price chart with volume, with the largest fall in that period noted beneath it.
  - A 30-day rolling volatility chart, annualised, showing how risk has changed through the year.
  - Return, volatility, max drawdown, beta and correlation to Bitcoin, 1-day VaR and expected shortfall at 95%, and Sharpe and Sortino ratios.
- **Risk table (Exhibit 4, Risk page):** every coin with a full year of prices, side by side, sortable by any measure. Sorted by Sharpe ratio by default.

![Risk table with VaR, expected shortfall, Sharpe and Sortino for each coin](assets/screenshot-risk.png)

- **Risk and return (Exhibit 5):** each coin placed by one-year volatility against what $100 a year ago is worth now, with dot size showing market value.
- **Correlation grid (Exhibit 6):** how the daily returns of the 10 largest coins moved together over the year.
- **Portfolio builder (Exhibit 7, Portfolio page):**
  - Pick a preset (Bitcoin only, 60/40 Bitcoin and Ethereum, equal weight or market-value weight of the top 10) or type your own weights.
  - Set the amount invested and an annual risk-free rate for the Sharpe and Sortino ratios.
  - Shows the portfolio's value, return, volatility, drawdown, VaR and expected shortfall in dollars, and its value against holding Bitcoin alone.
  - A plain-English note compares the mix's volatility with the weighted average of its coins, which is the gain from diversification.

![Portfolio builder with weights, risk figures and value against Bitcoin](assets/screenshot-portfolio.png)

## How the measures are calculated

All measures use the past year of daily closing prices in US dollars and are calculated in [`assets/metrics.js`](assets/metrics.js), with tests in [`tests/`](tests/).

| Measure | Calculation |
|---|---|
| Volatility | Standard deviation of daily log returns × √365 (crypto trades every day) |
| Rolling volatility | The same, over each trailing 30-day window |
| Max drawdown | Largest fall from a previous high to a later low |
| 1-day VaR, 95% | The 5th percentile of daily returns (historical, linear interpolation), shown as a loss |
| Expected shortfall, 95% | Average of the daily returns at or below that 5th percentile |
| Sharpe ratio | (Average daily return − daily risk-free rate) ÷ standard deviation, × √365 |
| Sortino ratio | As Sharpe, but dividing by downside deviation, so only returns below the risk-free rate count |
| Beta and correlation | Each coin's daily returns against Bitcoin's on the same dates |
| Portfolio | Daily returns of the chosen coins on shared dates, rebalanced to fixed weights every day |

VaR and expected shortfall are historical: they assume the past year is a fair guide to the next day, which it may not be. Crypto returns have fat tails, so a bad day can be much worse than the VaR figure.

## How it works

```
CoinPaprika ──live, in the browser──> ranking, prices, market value, 24h/7d changes
Kraken      ──live, in the browser──> one year of daily prices for the selected coin
   (Coinbase, Binance.US as fallbacks)

Daily GitHub Action ──> data/markets.json, history.json, history.csv
   (a year of daily prices for the whole top 30: 30-day and 1-year changes,
    sparklines, the risk table, the portfolio builder, and a fallback if the
    live feeds fail)
```

- **Live prices** come from the free [CoinPaprika API](https://api.coinpaprika.com), called directly from the visitor's browser and refreshed every two minutes.
- **Daily price history** comes from [Kraken](https://docs.kraken.com/api/)'s public market data. Coinbase and Binance.US are used when Kraken doesn't list a coin. All three need no key and allow browser requests.
- **The daily snapshot:**
  - Once a day, [`.github/workflows/snapshot.yml`](.github/workflows/snapshot.yml) runs [`scripts/snapshot.py`](scripts/snapshot.py) to save a year of history for the whole top 30 in `data/`.
  - The page uses it for the 30-day and 1-year changes, the sparklines and the risk charts, and falls back to it if the live feeds are down, saying so in the status badge.
- **Wrapped tokens** such as WBTC and stETH track another coin's price and have no exchange market of their own, so they are labelled and left out of the risk table, charts and portfolio builder.
- **Stablecoins** (annualised volatility under 5% over 90 days) are left out of the risk views in the same way.

There is no build step and no server: the site is static HTML, CSS and JavaScript. [Chart.js](https://www.chartjs.org/) is committed to `assets/vendor/` rather than loaded from a CDN, so the page has no third-party dependency at run time and still works if that CDN is blocked or down. If the chart library cannot be loaded at all, the prices, table and correlation grid still render and the charts say so in place.

## Running it

```bash
python -m http.server 8000    # then open http://localhost:8000
npm test                      # statistics and risk-measure tests (Node 18+)
python -m pytest tests        # snapshot script tests
```

**Deploying.** The site is published to GitHub Pages by [`.github/workflows/pages.yml`](.github/workflows/pages.yml), which runs on every push to `main` and again after each daily snapshot, so the published data stays current. Any other static host works too: on Vercel or Netlify, import the repository with no build command. The site runs from a subfolder as well as a domain root.

**Daily snapshot.**
- The Action runs every day at 01:17 UTC and can be started by hand from the *Actions* tab.
- It commits updated files in `data/` only when something changed.
- It needs no API keys.

The [`powerbi/`](powerbi/) folder holds a Power BI version of the dashboard: a report template, its coin list and a PDF export.

## Disclaimer

For information only. Nothing here is investment advice. Past volatility does not predict future losses.
