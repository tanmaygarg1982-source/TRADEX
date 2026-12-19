# Free hosting on Render

The Blueprint uses one free Docker web service. The interface and API share one HTTPS origin. Render may suspend the service after inactivity, so the first request can take a minute.

## Deploy

1. Connect the GitHub repository in Render and choose **New > Blueprint**.
2. Select the deployment branch and review `render.yaml`. Confirm the plan is **Free** and there is no disk or paid resource.
3. Deploy and copy the service's HTTPS `onrender.com` origin.
4. Retrieve the public key from the service's `/api/storage-key` endpoint. Set `TRADEX_SERVICE_PUBLIC_KEY` to that key in the connected TRADEX Site's environment and redeploy the Site. The Site's D1 database stores encrypted SQLite snapshots.
5. Open the Render URL. The generated `TRADEX_JWT_SECRET` must remain stable across restarts. Back it up securely because it also derives the snapshot encryption key.

This configuration supports one application instance. Snapshots are limited to 4 MB compressed. The API returns a storage error if a change cannot be persisted. Keep the Site and its D1 database available.

Password recovery email requires `TRADEX_SMTP_HOST`, `TRADEX_SMTP_PORT`, `TRADEX_SMTP_USER`, `TRADEX_SMTP_PASSWORD`, and `TRADEX_SMTP_SENDER`. Never commit credentials. Set `TRADEX_PUBLIC_ORIGIN` and `TRADEX_CORS_ORIGINS` if adding a custom domain.

The runtime uses exported NumPy LSTM weights and numerical XGBoost trees for inference. Training still uses the full dependencies in `requirements.txt`. Yahoo data may be delayed or unavailable. Demo data is labelled, and some research datasets are illustrative. Review provider licensing before public use.
