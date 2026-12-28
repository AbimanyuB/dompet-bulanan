import datetime as dt
import os
import tempfile
from pathlib import Path

os.environ["GOOGLE_CLIENT_ID"] = "test-client"
os.environ["ALLOWED_EMAILS"] = "One@example.com, two@example.com"
os.environ["SESSION_SECRET"] = "x" * 40
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL") or (
    f"sqlite:///{(Path(tempfile.mkdtemp()) / 'test.db').as_posix()}"
)

import pytest
from fastapi.testclient import TestClient

import auth
import main
from db import Base, engine

TODAY = dt.date(2026, 12, 15)


@pytest.fixture
def anonymous(monkeypatch):
    monkeypatch.setattr(main, "today", lambda: TODAY)
    Base.metadata.drop_all(engine)
    with TestClient(main.app) as client:
        yield client


@pytest.fixture
def client(anonymous):
    session = auth.serializer.dumps({"email": "one@example.com", "name": "One"})
    anonymous.cookies.set(auth.COOKIE, session)
    return anonymous
