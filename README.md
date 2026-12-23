# Zarfolio

A portfolio tracker for the Pakistan Stock Exchange (PSX): website first, app later. **Gold and silver tracking is planned next.**

## Run

```
node serve.js
```

Open http://localhost:8765. Without the server the app still opens, but shows saved prices only ("○ Offline").

## What is where

| Path | Purpose |
|---|---|
| `index.html`, `styles.css`, `app.js`, `data.js` | The front end (plain HTML/CSS/JS, no build step). `data.js` holds the imported portfolios. |
| `serve.js`, `psx.js` | Local server: live prices (5-minute cache), history, index, company and announcement APIs. |
| `psx-data/` | Everything downloaded from the PSX data portal. See `psx-data/README.md`. |
| `samples/` | Design reference images. |

Your data is saved in the browser under the key `zarfolio-v1` (data from the old `psx-tracker-v2` key is migrated automatically).

## Charts

- **Dashboard and each holding:** All together / vs Invested (vs Cost on a holding) / vs KSE-100 / vs KMI-30, over 1M to 5Y, plus "Since first buy" on a holding.
- **KSE-100 and KMI-30 history is reconstructed** from constituents and daily prices (free-float weighted, anchored to the official current level), so it approximates the official index. Rebuild with `node psx-data/build-index-history.js`.

## Market tools

- **Shariah badge:** a crescent marks stocks that are members of the KMI All Shares index (index membership, not a fatwa). Home shows the share of a portfolio that is compliant.
- **Screener filters** (Market): Shariah only, index, sector, market cap, P/E, dividend yield, today, 1-year change, near 52-week high or low, minimum volume. 52-week figures come from `psx-data/json/stats52.json` (rebuild with `node psx-data/build-52w.js` after `build-history.js`).
- **Ticker strip:** under the header; pick KSE-100, KMI-30, KSE-30, your holdings or your watchlist.
- **Peers comparison** (company page): the largest companies in the same sector, plus any you add, with median P/E, dividend yield and market cap.
- **XD / XB / XR tags:** the exchange lists ex-dividend, ex-bonus and ex-right stocks as "SYMBOL XD"; Zarfolio maps them back to the base symbol and shows a small tag.

## Roadmap: gold and silver

Design choices already made so these can be added without rewrites:

- Holdings carry an `asset` class (`assetOf()` in `app.js`; only `EQUITY` today).
- Prices, history and charts go through generic helpers (`histFrom`, `analyse`, `drawLines`), not PSX-specific code.

Still to build:

1. A price source for gold and silver in PKR (spot rate and tola / gram / ounce conversion) and a daily history for the charts.
2. A holding model that is not a stock symbol (weight and unit, purity, buy price, making charges).
3. Allocation by asset class on the dashboard, and gold / silver in the performance charts.
4. Zakat on gold and silver (nisab values) alongside the existing zakat on shares.

## Data notes

- Company financials on the PSX portal are credited there to Capital Stake. Check the portal's terms before publishing anything built on it.
- Company logos: 568 small (56px) webp files in `psx-data/logos/`, downloaded for personal use from investify.pk company pages with `node psx-data/fetch-logos.js` (resumable, slow on purpose). Avatars fall back to coloured initials when a logo is missing. Their owners hold the rights; get licensed or official logos before publishing Zarfolio.

## Import trades from PDF or screenshot (importer.js)
`#/import` (or the "Import PDF / screenshot" button on a portfolio) reads a broker contract note, trade confirmation or screenshot in the browser: PDF text with pdf.js, images and scanned PDFs with Tesseract OCR (both loaded from cdnjs on first use; files are never uploaded). It extracts date, buy/sell, symbol, shares, price, commission, taxes and capital gains tax into an editable preview (edit, delete, add rows, skip rows, duplicate and oversell checks, cash impact). Only "Add to portfolio" writes data. Column headings are used when the note has them; otherwise quantity x price = amount is solved from the numbers, and fees printed once for the whole note are shared out by trade value. A trade can carry `cgt` (tax withheld on a sale), which reduces cash and counts in Taxes paid.
The Import page also has **Backup & restore**: download all portfolios as one JSON file and restore it later or on another device (the current data is copied to `zarfolio-v1-before-restore` first).
Cash entries can also be a "Past deposit": it raises Invested only (money put in earlier that is already reflected in the cash balance).

## Zakat calculator (zakat.js)
`#/zakat`: pick portfolios, treat shares as trading (full market value) or long-term (a zakatable % of value), optionally count portfolio cash, add bank cash, gold, silver, receivables and debts, and check the nisab (silver 52.5 tola or gold 7.5 tola, price per gram entered by hand). Shows zakat at 2.5%, less zakat already paid. Dividend purification lists dividends since the last zakat date with an adjustable rate. Settings persist in `S.zakatCalc`. An estimate only, not a religious ruling.

## Analytics and portfolio health (health.js)
`#/analytics` scores each portfolio 0-100 (A+ to F) on six weighted pillars: diversification 25, risk 32, holdings quality 25, income 6, liquidity 6, cash buffer 6. Performance (return vs KSE-100, Sharpe ratio) is scored 0-100 the same way but shown separately, on its own Performance tab — it stays out of the Health score itself, since it moves with the market rather than being something a portfolio structure decision changes.
Each holding also gets a 0-100 scorecard: valuation 22, earnings quality 28, momentum 17, risk 22, income 11 (a pillar with no data is dropped and the rest re-weighted).
Inputs: live screener (P/E, yield, volume), 1 year of daily closes (`/api/chart`), filed financials (`psx-data/companies`), reconstructed KSE-100 / KMI-30. Risk is today's weights applied to last year's prices (volatility, drawdown, beta, 95% VaR, expected shortfall, Sharpe with an assumed 11% risk-free rate, correlation, covariance risk share, beta stress test).
All thresholds and weights are constants at the top of `health.js` and are explained on the Method tab. Open a tab directly with `#/analytics/risk/ahl-d`. Informational only, not investment advice.
`node psx-data/fetch-missing-companies.js` fills company files for symbols the first crawl missed (those listed with an XD / XB / XR suffix).

## Login and cloud sync (cloud.js, deploy/)
`firebase-config.js` holds the Firebase web config. While it is `null` the app runs locally with no login. With a config, the app is locked behind a login screen (email/password or Google), and every change is saved to Firestore at `users/{uid}/state/main` (one JSON document per user, rules in `deploy/firestore.rules`); other devices pick up changes live (last write wins). The first sign-in uploads whatever is in the browser. Sign-out clears the browser copy.
Publishing: `node deploy/prepare.js` builds a website folder with no personal data plus the price backend; steps for Firebase Hosting + Cloud Run are in `deploy/DEPLOY.md`.

## Mobile app (mobile/)
Capacitor shell that loads the hosted site. Android: `cd mobile/android` then `gradlew.bat assembleDebug` gives app-debug.apk (copy: Zarfolio-debug.apk). After changing web files redeploy the site; the app picks them up. iOS needs a Mac or a cloud build service plus an Apple developer account. The site is also an installable PWA (manifest.webmanifest, sw.js).
