# Architecture

~~~mermaid
flowchart LR
  Browser[React and TypeScript] --> REST[FastAPI REST]
  Browser --> WS[WebSocket market stream]
  REST --> Cache[TTL market cache]
  WS --> Cache
  Cache --> Yahoo[Yahoo Finance]
  Cache --> Demo[Labelled synthetic fallback]
  REST --> DB[SQLAlchemy and SQLite]
  REST --> ML[LSTM and XGBoost artifacts]
  REST --> RSS[Google News RSS]
~~~

## Request lifecycle

The frontend uses typed requests and lazy routes. The Vite development server proxies API and WebSocket traffic to FastAPI. Market services validate symbols against an allowlist, cache OHLCV and calculate causal indicators. The stream sends a quote every 30 seconds. A source label accompanies each quote.

Personal records are scoped to the authenticated user. Access tokens are short lived and kept in memory. Refresh tokens are random, hashed in the database, rotated on use and stored in an HttpOnly cookie. Passwords are hashed with bcrypt.

The training script creates feature windows, fits a scaler on training data, selects the LSTM using validation data and evaluates both models on a later test interval. Saved artifacts are loaded by the prediction service.

## Persistence

Alembic creates users, refresh sessions, password reset tokens, watchlist items, holdings, notes, trades, price alerts, notifications, saved filters, contact messages, model runs and personal daily OHLCV entries. The trained artifacts live under `backend/app/ml/artifacts`. Startup registers saved model metadata in the model runs table, available through `/api/models`.

## Operational limits

The market cache and login throttling are per process. Alerts are evaluated when an authenticated browser polls, so they are not an always-on server notification service. SQLite requires persistent storage and a single writable instance. RSS scores describe headline language only. Flow data, event dates and options data are illustrative.

