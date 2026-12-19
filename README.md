# TRADEX

An interactive stock analytics dashboard with a responsive interface, technical indicators, a local forecasting model, a trade journal and optional account storage.

## Run locally

Install Node.js 22.16 or newer, then open a terminal in this folder.

```sh
npm start
```

Open http://127.0.0.1:3000. No dependency installation is required. Run the automated checks with `npm test`.

## Features

- Explore 14 instruments with candlestick and line charts, volume, moving averages and keyboard-accessible chart inspection.
- Manage a watchlist, price thresholds, notes and a paper-trade journal with profit and loss.
- Inspect RSI, MACD, ATR, Bollinger bands and pivot levels.
- View a ridge-regression forecast with walk-forward error measurements. Forecasts are estimates and do not execute trades.
- Import daily OHLCV CSV files, export workspace data and choose a color theme.
- Register or sign in on the Node server to retain a workspace across browsers. Guest workspaces are stored on the server using an HTTP-only session cookie.

## Data sources

The default prices and history are deterministic synthetic samples. They are suitable for exploring the interface and are not live market quotes. Alerts check the latest loaded price when the dashboard updates. They do not send background notifications.

For optional provider data, copy `.env.example` to `.env` and set `TWELVE_DATA_API_KEY`. Restart the server and choose Twelve Data in Settings. The key stays on the server. The default mapping uses NSE stock symbols. Index coverage and intraday access depend on your provider plan. Override symbols with a JSON object in `TWELVE_DATA_SYMBOLS`, using your provider's identifiers.

Provider reference: https://support.twelvedata.com/en/articles/5203360-batch-api-requests

For CSV import, select an instrument in Settings and provide 65–1,000 daily rows with the header below. Dates must use YYYY-MM-DD and values must be valid OHLCV numbers.

```csv
date,open,high,low,close,volume
```

## Hosting

GitHub Pages serves the static dashboard. In that mode, workspace data stays in the current browser and server accounts and provider connections are unavailable. Open the Node server to use those features.

The project also includes a Cloudflare Worker build for Sites hosting with D1 workspace storage. Run `npm run build:worker` to produce `dist/`. The database schema is in `drizzle/`. The hosted provider key and optional symbol mapping are configured as server environment variables.

For a Sites deployment, copy `.openai/hosting.example.json` to `.openai/hosting.json` and set your own Site project ID. The example ID is only for local builds. Keep real environment variables and credentials out of source control.

For a hosted server, set `HOST=0.0.0.0` and the platform's `PORT`. Put it behind HTTPS, set `PUBLIC_ORIGIN` to the exact public origin without a trailing slash, and set `COOKIE_SECURE=1`. Mount persistent storage and point `TRADEX_DATA_DIR` to it. The default data directory is `data/sessions`. Back up this directory securely. This file-based deployment is intended for a single server instance. Add a managed database, operational monitoring and appropriate abuse protection before a public production launch.

TRADEX is an analytics and journaling tool. It does not connect to a broker or place orders.
