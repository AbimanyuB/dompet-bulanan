"""Database models and session handling. Amounts are whole rupiah."""

import datetime as dt
from collections.abc import Iterator

from sqlalchemy import (
    JSON,
    BigInteger,
    CheckConstraint,
    Connection,
    ForeignKey,
    String,
    UniqueConstraint,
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


class Pocket(Base):
    """Something money is set aside for, such as weekly cooking, within a category."""

    __tablename__ = "pockets"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), index=True)

    __table_args__ = (UniqueConstraint("category_id", "name"),)


class Month(Base):
    __tablename__ = "months"

    month: Mapped[str] = mapped_column(String(7), primary_key=True)  # YYYY-MM
    income: Mapped[int] = mapped_column(BigInteger, default=0)

    __table_args__ = (CheckConstraint("income >= 0"),)


class Allocation(Base):
    """The budget of one pocket in one month."""

    __tablename__ = "allocations"

    month: Mapped[str] = mapped_column(ForeignKey("months.month"), primary_key=True)
    pocket_id: Mapped[int] = mapped_column(ForeignKey("pockets.id"), primary_key=True)
    amount: Mapped[int] = mapped_column(BigInteger)

    __table_args__ = (CheckConstraint("amount >= 0"),)


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[dt.date] = mapped_column(index=True)
    pocket_id: Mapped[int] = mapped_column(ForeignKey("pockets.id"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str] = mapped_column(String(120))

    __table_args__ = (CheckConstraint("amount > 0"),)


class Goal(Base):
    """A savings target. Savings are separate from the monthly budget."""

    __tablename__ = "goals"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    target: Mapped[int] = mapped_column(BigInteger)
    target_date: Mapped[dt.date | None]
    milestones: Mapped[list[dict]] = mapped_column(JSON)  # [{"name": str, "amount": int}]

    __table_args__ = (CheckConstraint("target > 0"),)


class Deposit(Base):
    __tablename__ = "deposits"

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id"), index=True)
    date: Mapped[dt.date]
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


def migrate_categories_to_pockets(connection: Connection) -> None:
    """Version 1 budgeted categories directly. Give each used category a pocket of the same name.

    Pockets reuse the category ids, so existing rows only need their column renamed.
    """
    columns = {column["name"] for column in inspect(connection).get_columns("allocations")}
    if "category_id" not in columns:
        return
    if IS_SQLITE:
        raise RuntimeError("Local database is from version 1: delete the .db file and restart")
    for statement in (
        """INSERT INTO pockets (id, name, category_id)
           SELECT id, name, id FROM categories
           WHERE id IN (SELECT category_id FROM allocations
                        UNION SELECT category_id FROM transactions)""",
        "SELECT setval('pockets_id_seq', (SELECT coalesce(max(id), 0) + 1 FROM pockets), false)",
        "ALTER TABLE allocations DROP CONSTRAINT allocations_category_id_fkey",
        "ALTER TABLE allocations RENAME COLUMN category_id TO pocket_id",
        """ALTER TABLE allocations ADD CONSTRAINT allocations_pocket_id_fkey
           FOREIGN KEY (pocket_id) REFERENCES pockets (id)""",
        "ALTER TABLE transactions DROP CONSTRAINT transactions_category_id_fkey",
        "ALTER TABLE transactions RENAME COLUMN category_id TO pocket_id",
        """ALTER TABLE transactions ADD CONSTRAINT transactions_pocket_id_fkey
           FOREIGN KEY (pocket_id) REFERENCES pockets (id)""",
        "ALTER INDEX ix_transactions_category_id RENAME TO ix_transactions_pocket_id",
    ):
        connection.execute(text(statement))


def init_db() -> None:
    """Create the tables, and the starter categories the first time only."""
    with engine.begin() as connection:
        if not IS_SQLITE:
            # Two cold starts can run this at once; the lock makes them take turns.
            connection.execute(text("SELECT pg_advisory_xact_lock(727265)"))
        is_new = not inspect(connection).has_table(Category.__tablename__)
        Base.metadata.create_all(connection)
        migrate_categories_to_pockets(connection)
        if is_new:
            connection.execute(
                insert(Category),
                [{"name": n, "icon": i, "color": c} for n, i, c in DEFAULT_CATEGORIES],
            )


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
