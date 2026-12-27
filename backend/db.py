"""Database models and session handling. Amounts are whole rupiah."""

import datetime as dt
from collections.abc import Iterator

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    String,
    create_engine,
    event,
    insert,
    inspect,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from sqlalchemy.pool import NullPool

from config import DATABASE_URL

IS_SQLITE = DATABASE_URL.startswith("sqlite")

if IS_SQLITE:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")
else:
    # Serverless: the provider's pooler owns the connections. Transaction poolers
    # do not support server-side prepared statements.
    engine = create_engine(
        DATABASE_URL, poolclass=NullPool, connect_args={"prepare_threshold": None}
    )


class Base(DeclarativeBase):
    pass


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40), unique=True)
    icon: Mapped[str] = mapped_column(String(20))
    color: Mapped[str] = mapped_column(String(20))


class Month(Base):
    __tablename__ = "months"

    month: Mapped[str] = mapped_column(String(7), primary_key=True)  # YYYY-MM
    income: Mapped[int] = mapped_column(BigInteger, default=0)

    __table_args__ = (CheckConstraint("income >= 0"),)


class Allocation(Base):
    """The budget of one category in one month."""

    __tablename__ = "allocations"

    month: Mapped[str] = mapped_column(ForeignKey("months.month"), primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), primary_key=True)
    amount: Mapped[int] = mapped_column(BigInteger)

    __table_args__ = (CheckConstraint("amount >= 0"),)


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[dt.date] = mapped_column(index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str] = mapped_column(String(120))

    __table_args__ = (CheckConstraint("amount > 0"),)


DEFAULT_CATEGORIES = [
    ("Makan & minum", "utensils", "peach"),
    ("Belanja rumah", "cart", "mint"),
    ("Transportasi", "car", "sky"),
    ("Tempat tinggal", "home", "lilac"),
    ("Tagihan & internet", "receipt", "butter"),
    ("Kesehatan", "heart", "rose"),
    ("Hiburan", "film", "aqua"),
    ("Lainnya", "tag", "sand"),
]


def init_db() -> None:
    """Create the tables, and the starter categories the first time only."""
    with engine.begin() as connection:
        if not IS_SQLITE:
            # Two cold starts can run this at once; the lock makes them take turns.
            connection.execute(text("SELECT pg_advisory_xact_lock(727265)"))
        is_new = not inspect(connection).has_table(Category.__tablename__)
        Base.metadata.create_all(connection)
        if is_new:
            connection.execute(
                insert(Category),
                [{"name": n, "icon": i, "color": c} for n, i, c in DEFAULT_CATEGORIES],
            )


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
