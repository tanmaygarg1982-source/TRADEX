"""Encrypted SQLite snapshots for a single free-tier application instance.

The remote store verifies an Ed25519 signature using this service's public key.
The database encryption key and signing key are derived independently.
"""
import asyncio
import base64
from contextlib import closing
import hashlib
import json
import logging
import os
from pathlib import Path
import sqlite3
import threading
import time
import urllib.request
import zlib

from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import event
from sqlalchemy.orm import Session

from .config import BACKEND_DIR, get_settings
from .database import get_engine

log = logging.getLogger(__name__)
settings = get_settings()
lock = asyncio.Lock()
dirty = threading.Event()
ready = False
MAX_SNAPSHOT = 4 * 1024 * 1024


@event.listens_for(Session, "after_commit")
def mark_changed(_session):
    if settings.storage_url:
        dirty.set()


def key(label: bytes) -> bytes:
    return hashlib.sha256(label + settings.jwt_secret.encode()).digest()


def signing_key():
    return Ed25519PrivateKey.from_private_bytes(key(b"tradex-storage-sign:"))


def public_key() -> str:
    raw = signing_key().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return base64.b64encode(raw).decode()


def remote(method: str, body: bytes = b"") -> bytes:
    stamp = str(int(time.time()))
    path = "/api/tradex-storage"
    message = f"{method}\n{path}\n{stamp}\n{hashlib.sha256(body).hexdigest()}".encode()
    signature = base64.b64encode(signing_key().sign(message)).decode()
    request = urllib.request.Request(settings.storage_url, data=body if method == "PUT" else None,
        method=method, headers={"X-Tradex-Time": stamp, "X-Tradex-Signature": signature,
                                "Content-Type": "application/octet-stream"})
    with urllib.request.urlopen(request, timeout=35) as response:
        result = response.read(MAX_SNAPSHOT + 1)
    if len(result) > MAX_SNAPSHOT:
        raise ValueError("Snapshot is too large.")
    return result


def database_path() -> Path:
    if not settings.database_url.startswith("sqlite:///"):
        raise ValueError("Snapshot storage requires SQLite.")
    return Path(settings.database_url.removeprefix("sqlite:///"))


def restore():
    blob = remote("GET")
    if blob:
        raw = zlib.decompress(AESGCM(key(b"tradex-storage-encrypt:")).decrypt(blob[:12], blob[12:], None))
        with closing(sqlite3.connect(":memory:")) as check:
            check.deserialize(raw)
            if check.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ValueError("Invalid database snapshot.")
        get_engine().dispose()
        path = database_path()
        temporary = path.with_suffix(".restore")
        temporary.write_bytes(raw)
        os.replace(temporary, path)
        command.upgrade(Config(str(BACKEND_DIR / "alembic.ini")), "head")
    from .ml.registry import register_models
    register_models()
    dirty.set()


def save():
    with closing(sqlite3.connect(str(database_path()))) as source, closing(sqlite3.connect(":memory:")) as target:
        source.backup(target)
        raw = target.serialize()
    nonce = os.urandom(12)
    blob = nonce + AESGCM(key(b"tradex-storage-encrypt:")).encrypt(nonce, zlib.compress(raw), None)
    if len(blob) > MAX_SNAPSHOT:
        raise ValueError("Snapshot exceeds the free storage limit.")
    remote("PUT", blob)
    dirty.clear()


async def prepare():
    global ready
    async with lock:
        if not ready:
            await asyncio.to_thread(restore)
            ready = True
        if dirty.is_set():
            await asyncio.to_thread(save)


async def handle(request, call_next):
    """Run mutations serially and acknowledge them only after durable storage."""
    from fastapi.responses import JSONResponse
    try:
        await prepare()
        writes = request.method in {"POST", "PUT", "PATCH", "DELETE"} or request.url.path == "/api/alerts"
        if not writes:
            return await call_next(request)
        async with lock:
            if dirty.is_set():
                await asyncio.to_thread(save)
            response = await call_next(request)
            if dirty.is_set():
                await asyncio.to_thread(save)
            return response
    except (OSError, ValueError, RuntimeError):
        log.exception("Persistent storage is unavailable.")
        return JSONResponse({"detail": "Persistent storage is temporarily unavailable. Please retry."}, status_code=503)
