# TRADEX

A cinematic Indian market research terminal with a React frontend, FastAPI backend, SQLite workspace and an evaluated LSTM/XGBoost forecasting pipeline. Built for educational demonstrations.

Data may be delayed. For educational purposes only. Not financial advice.

## Windows and VS Code

Install Python 3.11 x64 and Node.js 22.12 or newer. Open the extracted `tradex` folder in VS Code. Run these commands from the project root in two terminals.

### Terminal 1

~~~powershell
Set-Location .\backend
py -3.11 -m venv .venv
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
~~~

### Terminal 2

~~~powershell
Set-Location .\frontend
npm ci
Copy-Item .env.example .env
npm run dev
~~~

Open http://127.0.0.1:5173. API documentation is at http://127.0.0.1:8000/docs.

After installing the dependencies and creating the virtual environment, you can also start both servers from the project root with

~~~powershell
node .\tools\start-local.cjs
~~~

This starts detached local servers and writes logs to `.runtime`. It reuses an existing TRADEX server when available.

The overview shows the 3D hero and ticker. Markets shows indices, breadth and sectors. Open an instrument for candles, indicators and exports. Use the account button to create a private workspace. Ctrl+K searches instruments and pages.

See [API reference](docs/API.md) for the REST and WebSocket routes.

## Data and models

Yahoo Finance is requested through yfinance. Responses are cached for 90 seconds. If a request fails, reproducible synthetic OHLCV is labelled **Demo data**. Intraday history depends on provider availability. Market status uses weekday session hours and does not account for exchange holidays. Institutional flows, calendar events and the option-chain lab use clearly marked illustrative data. Fundamentals can be unavailable.

The legacy TATAMOTORS.NS input maps to TMPV.NS following the [NSE symbol change](https://nsearchives.nseindia.com/content/circulars/CML70875.pdf). Historical series around corporate actions need independent review.

The project includes evaluated symbol-specific models where Yahoo history was available, plus a synthetic RELIANCE.NS reference model for offline demonstrations. Stocks without a saved model use a labelled reference model. The prediction page identifies its training symbol and source. The bundled experiments can underperform the naive baseline. These estimates have no demonstrated trading advantage.

Train a symbol on Yahoo daily history from the backend directory.

~~~powershell
.\.venv\Scripts\python.exe -m app.ml.train --symbol TCS.NS --epochs 12
~~~

Train explicitly on synthetic data when offline.

~~~powershell
.\.venv\Scripts\python.exe -m app.ml.train --symbol TCS.NS --demo --epochs 5
~~~

Training requires at least 1,260 daily observations. Yahoo training refuses a synthetic fallback. For a resumable universe run, first execute `python -m app.ml.fetch`, then `python -m app.ml.train_all --cached --workers 2` with the virtual environment interpreter. The fetch step saves checksummed local data and reports unavailable symbols. Retry missing symbols later. Restart the API after replacing a loaded model. See [ML notes](docs/ML_NOTES.md) and the [notebook](docs/ML_Research.ipynb).

## Features

- Markets, sector heatmap, breadth gauge, session clock and a 25-stock universe
- Candles, volume, SMA, EMA, bands, RSI, MACD, pivot levels, chart drawings and CSV/PNG export
- Forecasts, direction probabilities, feature importance, baseline comparison and held-out backtest
- Screener with saved filters, comparison and correlation, sample option chain, risk calculator and daily checklist
- Private watchlists, holdings, notes, trade journal, daily OHLCV entries, alerts and notifications
- Learn Academy with pattern illustrations and quiz, RSS headlines with VADER sentiment
- Account creation, login, rotating refresh sessions and password recovery
- Responsive light/dark themes, accent selection, reduced effects and PWA support in production builds

## Screenshots

Captured from the local application in demo mode.

![Overview](docs/screenshots/overview.png)
![Markets](docs/screenshots/markets.png)
![Stock chart](docs/screenshots/stock.png)
![Prediction](docs/screenshots/prediction.png)

## Verification

Run from the project root.

~~~powershell
Set-Location .\backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m alembic check
~~~

~~~powershell
Set-Location .\frontend
npm test
npm run build
npm audit
~~~

## Configuration and deployment

Copy the example environment files before running. Keep secrets and databases out of Git. See [deployment](docs/DEPLOYMENT.md) for HTTPS, CORS, persistent storage and SMTP. Production password recovery requires SMTP configuration. Development exposes reset tokens locally for demonstrations and must never be exposed publicly.

The pinned python-jose dependency and its transitive ecdsa dependency were flagged by the dependency audit. The application restricts JWTs to HS256 with issuer, audience and expiry checks. Review and resolve the advisories before public deployment.

## Presentation material

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [ML explanation](docs/ML_NOTES.md)
- [Bundled model evaluation report](docs/MODEL_REPORT.md)
- [Viva cheat sheet](docs/VIVA.md)
- [Five-minute demo script](docs/DEMO.md)

## Troubleshooting

| Symptom | Fix |
|---|---|
| Python launcher missing | Install Python 3.11 x64 or use its full executable path. |
| API offline | Start Uvicorn on port 8000 and apply Alembic migrations. |
| Demo data badge | Yahoo is unavailable or rate-limited. Retry later. |
| Prediction unavailable | Train a model and restart the API. |
| TensorFlow installation is slow | Allow disk space and time for CPU packages. |
| Port already in use | Stop the conflicting process or update the proxy and port together. |
| PowerShell blocks activation | Invoke the virtual environment's python.exe directly. |
| Password reset email absent | Configure SMTP for production or use local development mode. |
| PWA not installable | Use the production build over HTTPS or localhost. |

