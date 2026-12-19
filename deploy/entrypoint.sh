#!/bin/sh
set -eu
mkdir -p /var/data
chown appuser:appuser /var/data
exec gosu appuser sh -c 'python -m alembic upgrade head && exec python -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-10000}"'
