# Viva cheat sheet

## Architecture

**Why React and FastAPI?** React manages interactive views while FastAPI provides typed endpoints and separates data processing from presentation.

**How does data flow?** The browser requests a market endpoint. The backend checks its cache, queries Yahoo when needed and returns OHLCV with a source label. WebSockets deliver periodic quotes.

**Why SQLite?** It makes a single-instance demonstration easy to reproduce. A multi-instance deployment should use a shared database and distributed cache.

**How are accounts protected?** Passwords are hashed with bcrypt. Access tokens expire quickly. Refresh tokens are hashed in storage, rotated and sent through an HttpOnly cookie.

## Machine learning

**Why LSTM?** It processes a sequence of technical features and estimates the next log return. Its value must be demonstrated against a baseline.

**Why XGBoost?** It provides a separate direction classifier and feature importance using the latest technical features.

**What is data leakage?** It occurs when information unavailable at prediction time influences training. The split is chronological and the scaler is fitted only on training examples.

**What is the baseline?** The last observed close. The bundled demo model has a higher MAE than this baseline.

**What does confidence mean?** It is the larger direction-class probability. It is not a guarantee or a calibrated probability of profit.

**Why use synthetic data?** It keeps the demonstration available when the provider fails. The interface labels synthetic data and the bundled training source.

## Product

**How are alerts triggered?** An authenticated browser polls the alert endpoint. A crossed threshold creates a notification and deactivates the alert.

**Can this place trades?** No. The portfolio and journal are educational records. No brokerage integration is present.

**What would production need?** Security review, reliable licensed data, persistent infrastructure, distributed rate limiting, monitoring, verified event feeds and independent model validation.

