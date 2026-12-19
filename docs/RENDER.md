# Permanent hosting on Render

The included `render.yaml` defines a Docker web service and a persistent SQLite disk. The interface and API share one HTTPS origin. A generated secret signs access tokens.

## Deploy

1. Connect the GitHub repository in the Render Dashboard.
2. Choose **New > Blueprint**, select the deployment branch, and use `render.yaml`.
3. Review the paid compute and disk costs before approving the Blueprint.
4. Wait for the build and health check, then open the service's `onrender.com` URL.

The default plan is 1 CPU / 2 GB RAM with a 1 GB disk. TensorFlow loads models on demand. Monitor memory and adjust the plan if needed. Keep a single instance with SQLite and back up the disk.

Password recovery email requires configuring `TRADEX_SMTP_HOST`, `TRADEX_SMTP_PORT`, `TRADEX_SMTP_USER`, `TRADEX_SMTP_PASSWORD`, and `TRADEX_SMTP_SENDER` in the service's environment. Never commit credentials. Set `TRADEX_PUBLIC_ORIGIN` and `TRADEX_CORS_ORIGINS` explicitly if you add a custom domain.

Yahoo Finance data may be delayed or unavailable. Demo data is labelled. Institutional flows, the calendar and option chains contain illustrative data. Review data-provider licensing and the security and operational guidance in `DEPLOYMENT.md` before opening the service to the public.
