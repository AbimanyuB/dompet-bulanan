"""Settings read from environment variables. Startup fails if a required one is missing."""

import os

ON_VERCEL = bool(os.getenv("VERCEL"))


def _required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Environment variable {name} is required, see .env.example")
    return value


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        if ON_VERCEL:
            raise RuntimeError("DATABASE_URL is required on Vercel: its disk is not persistent")
        return "sqlite:///dompet.db"
    # Providers hand out postgres:// or postgresql://; SQLAlchemy needs the driver name.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


GOOGLE_CLIENT_ID = _required("GOOGLE_CLIENT_ID")
ALLOWED_EMAILS = frozenset(
    email.strip().lower() for email in _required("ALLOWED_EMAILS").split(",") if email.strip()
)
SESSION_SECRET = _required("SESSION_SECRET")
if len(SESSION_SECRET) < 32:
    raise RuntimeError("SESSION_SECRET must be at least 32 characters")
DATABASE_URL = _database_url()
