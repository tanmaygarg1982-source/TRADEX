# Deployment guide

The following describes a deployment you can perform. No public deployment is created by this project.

## Frontend on Vercel

Set the project root to `frontend`, install with `npm ci`, build with `npm run build` and publish `dist`. Set `VITE_API_URL` to the HTTPS origin of the backend without a trailing slash. The included Vercel configuration routes application paths to the SPA.

## Backend on Render or Railway

Set the root to `backend` and use Python 3.11 x64. Install `requirements.txt`. Use a service with enough memory for TensorFlow. Run migrations before starting Uvicorn.

~~~sh
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
~~~

Configure the platform's Python version to 3.11. Set `TRADEX_ENVIRONMENT=production`, a random `TRADEX_JWT_SECRET` of at least 32 characters, `TRADEX_CORS_ORIGINS` to the exact frontend HTTPS origin, and `TRADEX_PUBLIC_ORIGIN` to that same origin. Use a persistent disk for `TRADEX_DATABASE_URL` and run a single writable instance with SQLite. Back up the database.

Password recovery requires `TRADEX_SMTP_HOST`, `TRADEX_SMTP_PORT`, `TRADEX_SMTP_USER`, `TRADEX_SMTP_PASSWORD` and `TRADEX_SMTP_SENDER`. SMTP uses STARTTLS. Production refresh cookies require HTTPS. Browsers may block third-party cookies across unrelated sites. Prefer custom domains under the same site or a same-origin reverse proxy.

For a same-origin proxy, route `/api` and WebSocket upgrades to the backend and leave `VITE_API_URL` empty. Configure CORS and the public origin for the deployed frontend. Test login, refresh, logout, password recovery and WebSocket upgrades in the target browser.

## Before public use

Review the flagged Python JWT dependencies, data-provider licensing, privacy and legal pages. The audit reports PYSEC-2026-1325 for ECDSA timing and PYSEC-2026-4298 for asymmetric-key confusion in python-jose. This application signs and verifies only HS256 with a private symmetric secret and an explicit algorithm allowlist. Review the advisories before deployment. Replace illustrative institutional flows and event dates with verified feeds. Add distributed rate limiting, persistent background alert processing, observability, backup recovery and independent model validation. Run tests and security scans against the deployed dependency set.

