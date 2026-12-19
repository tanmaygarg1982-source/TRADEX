from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app


def test_render_origin_defaults(monkeypatch):
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://tradex.example")
    settings = Settings(_env_file=None, environment="production", jwt_secret="x" * 64,
                        database_url="sqlite:///:memory:")
    assert settings.public_origin == "https://tradex.example"
    assert settings.allowed_origins == ["https://tradex.example"]


def test_built_frontend_and_api_routes():
    frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if not (frontend / "index.html").is_file():
        pytest.skip("Build the frontend to test same-origin hosting.")
    client = TestClient(app)
    for route in ("/", "/markets", "/stock/RELIANCE.NS"):
        response = client.get(route)
        assert response.status_code == 200
        assert "text/html" in response.headers["content-type"]
    assert client.get("/api/not-a-route").status_code == 404
    assert client.get("/assets/missing.js").status_code == 404
