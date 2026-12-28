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
    false,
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
    # What `income` adds up from: [{"name": str, "amount": int}]. Empty before version 3.
    sources: Mapped[list[dict] | None] = mapped_column(JSON)

    __table_args__ = (CheckConstraint("income >= 0"),)


class Allocation(Base):
    """The budget of one pocket in one month."""

    __tablename__ = "allocations"

    month: Mapped[str] = mapped_column(ForeignKey("months.month"), primary_key=True)
    pocket_id: Mapped[int] = mapped_column(ForeignKey("pockets.id"), primary_key=True)
    amount: Mapped[int] = mapped_column(BigInteger)

    __table_args__ = (CheckConstraint("amount >= 0"),)


class Recurring(Base):
    """An expense that returns every month. It is offered for recording, never recorded silently."""

    __tablename__ = "recurring"

    id: Mapped[int] = mapped_column(primary_key=True)
    day: Mapped[int]  # 29 to 31 fall on the last day of shorter months
    since: Mapped[dt.date]  # not offered for dates before it was set up
    pocket_id: Mapped[int] = mapped_column(ForeignKey("pockets.id"))
    amount: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str] = mapped_column(String(120))

    __table_args__ = (CheckConstraint("amount > 0"), CheckConstraint("day BETWEEN 1 AND 31"))


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[dt.date] = mapped_column(index=True)
    pocket_id: Mapped[int] = mapped_column(ForeignKey("pockets.id"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str] = mapped_column(String(120))
    recorded_by: Mapped[str | None] = mapped_column(String(100))
    recurring_id: Mapped[int | None] = mapped_column(
        ForeignKey("recurring.id", ondelete="SET NULL")
    )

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
    """Money put into a goal, or taken out of it when `withdrawal` is set."""

    __tablename__ = "deposits"

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id"), index=True)
    date: Mapped[dt.date]
    amount: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str] = mapped_column(String(120))
    withdrawal: Mapped[bool] = mapped_column(server_default=false(), default=False)

    __table_args__ = (CheckConstraint("amount > 0"),)

    @property
    def signed_amount(self) -> int:
        return -self.amount if self.withdrawal else self.amount


class Settings(Base):
    """The single row of settings both accounts share."""

    __tablename__ = "settings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    payday: Mapped[int]

    __table_args__ = (CheckConstraint("id = 1"), CheckConstraint("payday BETWEEN 1 AND 28"))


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


VERSION_3_COLUMNS = {
    ("months", "sources"): "JSON",
    ("transactions", "recorded_by"): "VARCHAR(100)",
    ("transactions", "recurring_id"): "INTEGER REFERENCES recurring (id) ON DELETE SET NULL",
    ("deposits", "withdrawal"): "BOOLEAN NOT NULL DEFAULT false",
}


def add_missing_columns(connection: Connection) -> None:
    """Version 3 only adds columns, so existing rows keep their values."""
    inspector = inspect(connection)
    for (table, column), definition in VERSION_3_COLUMNS.items():
        if column not in {existing["name"] for existing in inspector.get_columns(table)}:
            connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {definition}"))


def init_db() -> None:
    """Create the tables, and the starter categories the first time only."""
    with engine.begin() as connection:
        if not IS_SQLITE:
            # Two cold starts can run this at once; the lock makes them take turns.
            connection.execute(text("SELECT pg_advisory_xact_lock(727265)"))
        is_new = not inspect(connection).has_table(Category.__tablename__)
        Base.metadata.create_all(connection)
        migrate_categories_to_pockets(connection)
        add_missing_columns(connection)
        if is_new:
            connection.execute(
                insert(Category),
                [{"name": n, "icon": i, "color": c} for n, i, c in DEFAULT_CATEGORIES],
            )


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
