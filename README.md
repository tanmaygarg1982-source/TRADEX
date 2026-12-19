# TRADEX

## Cinematic terminal

The default page is a standalone educational market simulation. Open `index.html` directly, or host `index.html`, `style.css` and `script.js` together. No installation or build is needed. Google Fonts is optional and system fonts provide a fallback.

The simulated prices update every 1.6 seconds. Four updates advance one simulated minute. Charts, indicators and tables share the same price history. The LSTM + XGBoost label describes an illustrative architecture. The displayed forecast uses a local statistical estimate.

The footer links to the earlier full research workspace when its files are available. That workspace retains the live crypto feed, account storage and optional equity provider. The standalone three-file edition uses browser-local storage for notes, trades, alerts and preferences.

### Customize the standalone edition

1. Change `--accent` in `style.css` to set the default accent.
2. Change `--accent-rgb` to match its RGB channels.
3. Edit `--bg` and `--bg-deep` for the dark background.
4. Edit `--loss`, `--blue`, `--violet` and `--gold` for signal colors.
5. Change `--heading`, `--body` and `--mono` to adjust typography.
6. Update the Google Fonts link in `index.html` if you change font families.
7. Edit `definitions` in `script.js` for sample symbols, prices and volumes.
8. Change the interval at the final `setInterval` in `script.js` to adjust feed speed.

## Full research workspace

A responsive market research workspace for Indian equities and digital assets, with live crypto charts, technical analysis, daily data entry and account storage.

## Run locally

Install Node.js 22.16 or newer, then open a terminal in this folder.

```sh
npm start
```

Open http://127.0.0.1:3000. No dependency installation is required. Run the automated checks with `npm test`.

## Features

- Explore 18 instruments with candlestick and line charts, volume, moving averages, RSI, Bollinger bands, recent price levels and keyboard-accessible chart inspection.
- View Coinbase Exchange crypto prices and 24-hour charts, refreshed every 30 seconds while the page is visible.
- Record, edit, page through and export daily OHLCV observations. Analyze a saved dataset in Market analysis.
- Explore illustrated candlestick patterns and use the hypothetical risk/reward calculator.
- Manage a watchlist, price thresholds, notes and a paper-trade journal with profit and loss.
- Inspect RSI, MACD, ATR, Bollinger bands and pivot levels.
- View a ridge-regression forecast with walk-forward error measurements. Forecasts are estimates and do not execute trades.
- Import daily OHLCV CSV files, export workspace data and choose from nine themes.
- Register or sign in on the Node server to retain a workspace across browsers. Guest workspaces are stored on the server using an HTTP-only session cookie.

## Data sources

Crypto quotes and candles come from the public Coinbase Exchange endpoints. The browser may request public market data directly from Coinbase, with a server fallback. No account or API key is sent. Feed availability and rate limits can affect updates. Coinbase reference: https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles

Indian equity prices and indices use deterministic synthetic samples until a supported provider or your own daily data is selected. Alerts check the latest loaded price while the dashboard is open. They do not send background notifications.

For optional equity provider data, copy `.env.example` to `.env` and set `TWELVE_DATA_API_KEY`. Restart the server and choose Twelve Data in Settings. The key stays on the server. The default mapping uses NSE stock symbols. Index coverage and intraday access depend on your provider plan. Override symbols with a JSON object in `TWELVE_DATA_SYMBOLS`, using your provider's identifiers. Configured watchlist and index data refresh in the background approximately every five minutes, subject to provider limits.

Provider reference: https://support.twelvedata.com/en/articles/5203360-batch-api-requests

For CSV import, select an instrument in Settings and provide 65–1,000 daily rows with the header below. Dates must use YYYY-MM-DD and values must be valid OHLCV numbers.

```csv
date,open,high,low,close,volume
```

## Hosting

GitHub Pages serves the static dashboard, including the public crypto feed. In that mode, workspace data stays in the current browser and server accounts and keyed equity provider connections are unavailable. Open the Node server or hosted Site to use those features.

The project also includes a Cloudflare Worker build for Sites hosting with D1 workspace storage. Run `npm run build:worker` to produce `dist/`. The database schema is in `drizzle/`. The hosted provider key and optional symbol mapping are configured as server environment variables.

For a Sites deployment, copy `.openai/hosting.example.json` to `.openai/hosting.json` and set your own Site project ID. The example ID is only for local builds. Keep real environment variables and credentials out of source control.

For a hosted server, set `HOST=0.0.0.0` and the platform's `PORT`. Put it behind HTTPS, set `PUBLIC_ORIGIN` to the exact public origin without a trailing slash, and set `COOKIE_SECURE=1`. Mount persistent storage and point `TRADEX_DATA_DIR` to it. The default data directory is `data/sessions`. Back up this directory securely. This file-based deployment is intended for a single server instance. Add a managed database, operational monitoring and appropriate abuse protection before a public production launch.

TRADEX is an analytics and journaling tool. It does not connect to a broker or place orders.

Manrope and IBM Plex Mono are self-hosted under the SIL Open Font License. License files are in `fonts/`.
