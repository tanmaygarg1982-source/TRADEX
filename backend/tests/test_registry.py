from sqlalchemy import func, select

from app.ml import registry
from app.models import ModelRun


def test_bundled_models_register_idempotently(session_factory, monkeypatch):
    monkeypatch.setattr(registry, "get_engine", lambda: session_factory.kw["bind"])
    monkeypatch.setattr(registry, "get_session_factory", lambda: session_factory)
    count = registry.register_models()
    assert count >= 25
    assert registry.register_models() == 0
    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(ModelRun)) == count
