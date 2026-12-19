"""Foundation tests for security primitives and API health."""
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings
from app.database import get_db
from app.main import app
from app.security import create_access_token, decode_access_token, hash_password, verify_password


def test_password_hash_and_validation():
    encoded = hash_password("a-long-research-password")
    assert encoded != "a-long-research-password"
    assert verify_password("a-long-research-password", encoded)
    assert not verify_password("incorrect-password", encoded)
    assert not verify_password("a-long-research-password", "not-a-hash")
    with pytest.raises(ValueError):
        hash_password("short")
    with pytest.raises(ValueError):
        hash_password("é" * 37)


def test_access_token_and_invalid_token():
    token = create_access_token(42)
    assert decode_access_token(token) == 42
    with pytest.raises(ValueError):
        decode_access_token("invalid-token")
    with pytest.raises(ValueError):
        create_access_token(0)


def test_production_requires_secret():
    with pytest.raises(ValueError, match="Production requires"):
        Settings(environment="production", jwt_secret="", _env_file=None)
    with pytest.raises(ValueError, match="CORS origins"):
        Settings(cors_origins="*", _env_file=None)


@pytest.mark.anyio
async def test_health_checks_database(client):
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["database"] == "connected"
    assert response.headers["cache-control"] == "no-store"
    assert (await client.get("/docs")).status_code == 200


@pytest.mark.anyio
async def test_health_requires_migration():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    factory = sessionmaker(bind=engine)

    def override_db():
        with factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.get("/api/health")).status_code == 503
    finally:
        app.dependency_overrides.pop(get_db, None)
        engine.dispose()
