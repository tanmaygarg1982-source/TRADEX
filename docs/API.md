# API reference

The interactive OpenAPI documentation is available at http://127.0.0.1:8000/docs. All routes below use the /api prefix.

## Market research

| Method | Route | Purpose |
|---|---|---|
| GET | /health | Database and API health |
| GET | /symbols | Supported instrument universe |
| GET | /market/clock | IST weekday session status |
| GET | /market/ticker | Ticker quotes |
| GET | /market/overview | Indices, equities, breadth and sectors |
| GET | /market/caps | Market capitalization values |
| GET | /stock/{symbol} | Quote, range and pivot levels |
| GET | /stock/{symbol}/candles | OHLCV and indicators |
| GET | /stock/{symbol}/fundamentals | Available company fundamentals |
| GET | /compare?first=TCS.NS&second=INFY.NS | Normalized performance and correlation |
| GET | /options/{symbol} | Illustrative option chain |
| GET | /news | RSS headlines and sentiment |
| GET | /predict/{symbol} | Forecast and held-out evaluation |
| GET | /models | Registered model metrics |
| WebSocket | /ws/market/{symbol} | Periodic quote updates |

Use demo=true on supported market and prediction routes to request synthetic input. Candle timeframes are 1m, 5m, 15m, 1D, 1W, 1M, 1Y and 5Y. The provider may limit intraday history.

## Accounts

POST /auth/signup and /auth/login accept an email and password. Passwords must contain at least 12 characters and at most 72 UTF-8 bytes. The response includes a short-lived access token. The refresh token is an HttpOnly cookie.

POST /auth/refresh rotates the refresh session. POST /auth/logout revokes it. POST /auth/forgot-password requests a reset and POST /auth/reset-password accepts a token and new password. Production delivery requires SMTP.

## Private workspace

Send the access token in the Authorization header as a Bearer token.

| Resource | Methods |
|---|---|
| /watchlist | GET, POST, DELETE /watchlist/{id} |
| /portfolio | GET, POST, DELETE /portfolio/{id}, GET /portfolio/history |
| /notes | GET, POST, PUT /notes/{id}, DELETE /notes/{id} |
| /trades | GET, POST, PUT /trades/{id}, DELETE /trades/{id} |
| /daily-entries | GET, POST, PUT /daily-entries/{id}, DELETE /daily-entries/{id} |
| /filters | GET, POST, DELETE /filters/{id} |
| /alerts | GET, POST, DELETE /alerts/{id} |
| /notifications | GET, PUT /notifications/{id}/read |

POST /contact saves a feedback message. Swagger lists request schemas and validation errors.

