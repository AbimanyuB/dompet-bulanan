"""Dompet Bulanan API. Every route except sign-in requires an allowlisted session."""

import datetime as dt
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager, contextmanager
from io import BytesIO
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Path, Query, Request
from fastapi.responses import JSONResponse, Response
from openpyxl import Workbook
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import delete, exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import auth
from config import ON_VERCEL
from db import (
    Allocation,
    Category,
    Deposit,
    Goal,
    Month,
    Pocket,
    Recurring,
    Settings,
    Transaction,
    get_session,
    init_db,
)
from insights import MonthFigures, month_of, month_start, occurrence, recommend, rupiah, shift_month

TIMEZONE = ZoneInfo("Asia/Jakarta")
TREND_MONTHS = 6
RECOMMENDATION_MONTHS = 3
SEARCH_LIMIT = 200
MONTH_PATTERN = r"^20\d{2}-(0[1-9]|1[0-2])$"

DB = Annotated[Session, Depends(get_session)]
MonthKey = Annotated[str, Path(pattern=MONTH_PATTERN)]
Day = Annotated[dt.date, Field(ge=dt.date(2000, 1, 1), le=dt.date(2099, 12, 31))]
Rupiah = Annotated[int, Field(ge=0, le=1_000_000_000_000)]
PositiveRupiah = Annotated[int, Field(gt=0, le=1_000_000_000_000)]
Icon = Literal[
    "utensils", "cart", "car", "home", "receipt", "heart", "film", "tag",
    "baby", "book", "coffee", "gift", "plane", "shirt", "paw", "wallet",
]  # fmt: skip
Color = Literal["peach", "mint", "sky", "lilac", "butter", "rose", "aqua", "sand"]


def text_field(max_length: int):
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)
    ]


class CategoryIn(BaseModel):
    name: text_field(40)
    icon: Icon
    color: Color


class CategoryOut(CategoryIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class TransactionIn(BaseModel):
    date: Day
    pocket_id: int
    amount: PositiveRupiah
    note: text_field(120)


class TransactionCreate(TransactionIn):
    recurring_id: int | None = None


class TransactionOut(TransactionCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    recorded_by: str | None


class RecurringIn(BaseModel):
    day: Annotated[int, Field(ge=1, le=31)]
    pocket_id: int
    amount: PositiveRupiah
    note: text_field(120)


class RecurringOut(RecurringIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class TransferIn(BaseModel):
    from_id: int
    to_id: int
    amount: PositiveRupiah


class PocketIn(BaseModel):
    name: text_field(40)
    category_id: int
    amount: Rupiah


class PocketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    category_id: int


class Milestone(BaseModel):
    name: text_field(40)
    amount: PositiveRupiah


class GoalIn(BaseModel):
    name: text_field(40)
    target: PositiveRupiah
    target_date: Day | None = None
    milestones: Annotated[list[Milestone], Field(max_length=20)] = []

    @model_validator(mode="after")
    def order_milestones(self):
        if any(milestone.amount > self.target for milestone in self.milestones):
            raise ValueError("a milestone is above the target")
        self.milestones.sort(key=lambda milestone: milestone.amount)
        return self


class DepositIn(BaseModel):
    date: Day
    amount: PositiveRupiah
    note: text_field(120)
    withdrawal: bool = False


class DepositOut(DepositIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class GoalOut(GoalIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    saved: int
    deposits: list[DepositOut]


class IncomeSource(BaseModel):
    name: text_field(40)
    amount: PositiveRupiah


class IncomeIn(BaseModel):
    sources: Annotated[list[IncomeSource], Field(max_length=20)]


class SettingsIn(BaseModel):
    payday: Annotated[int, Field(ge=1, le=28)]


class ApplyIn(BaseModel):
    overwrite: bool = False


class DuplicateIn(BaseModel):
    target: Annotated[str, Field(pattern=MONTH_PATTERN)]
    overwrite: bool = False


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


app = FastAPI(
    title="Dompet Bulanan API",
    lifespan=lifespan,
    docs_url="/api/docs",
    # Without the schema the docs page is off too; it is only needed locally.
    openapi_url=None if ON_VERCEL else "/api/openapi.json",
)
api = APIRouter(prefix="/api", dependencies=[Depends(auth.current_user)])


@app.exception_handler(IntegrityError)
def on_conflict(_request: Request, _error: IntegrityError) -> JSONResponse:
    """The other person changed the same row first."""
    return JSONResponse({"detail": "Data baru saja berubah. Muat ulang lalu coba lagi."}, 409)


def today() -> dt.date:
    return dt.datetime.now(TIMEZONE).date()


def get_payday(db: Session) -> int:
    row = db.get(Settings, 1)
    return row.payday if row else 1


def this_month(payday: int) -> str:
    return month_of(today(), payday)


def in_months(date, first: str, last: str, payday: int):
    """Whether a date column falls in the budget months `first` to `last`."""
    return (date >= month_start(first, payday)) & (date < month_start(shift_month(last, 1), payday))


def ensure_month(db: Session, month: str) -> Month:
    """Get or create the month, locked so two people cannot change its plan at once."""
    row = db.get(Month, month, with_for_update=True)
    if row is None:
        row = Month(month=month, income=0)
        db.add(row)
        db.flush()
    return row


def get_or_404(db: Session, model, key):
    row = db.get(model, key)
    if row is None:
        raise HTTPException(404, "Data tidak ditemukan. Mungkin sudah dihapus.")
    return row


def load_figures(db: Session, last: str, count: int, payday: int) -> list[MonthFigures]:
    """Income, budgets and spending for the `count` months ending at `last`."""
    keys = [shift_month(last, -i) for i in reversed(range(count))]
    figures = {key: MonthFigures(key) for key in keys}
    for row in db.scalars(select(Month).where(Month.month.in_(keys))):
        figures[row.month].income = row.income
    for row in db.scalars(select(Allocation).where(Allocation.month.in_(keys))):
        figures[row.month].budgets[row.pocket_id] = row.amount
    rows = db.execute(
        select(Transaction.date, Transaction.pocket_id, func.sum(Transaction.amount))
        .where(in_months(Transaction.date, keys[0], last, payday))
        .group_by(Transaction.date, Transaction.pocket_id)
    )
    for date, pocket_id, total in rows:
        spent = figures[month_of(date, payday)].spent
        spent[pocket_id] = spent.get(pocket_id, 0) + int(total)
    return list(figures.values())


def pending_expenses(db: Session, month: str, payday: int) -> list[tuple[dt.date, Recurring]]:
    """Monthly expenses not recorded yet, by date. Only the current month has any."""
    if month != this_month(payday):
        return []
    recorded = set(
        db.scalars(
            select(Transaction.recurring_id).where(
                in_months(Transaction.date, month, month, payday)
            )
        )
    )
    dated = (
        (occurrence(month, payday, row.day), row)
        for row in db.scalars(select(Recurring).order_by(Recurring.id))
        if row.id not in recorded
    )
    return sorted((pair for pair in dated if pair[0] >= pair[1].since), key=lambda pair: pair[0])


@api.get("/settings")
def get_settings(db: DB) -> SettingsIn:
    return SettingsIn(payday=get_payday(db))


@api.put("/settings", status_code=204)
def update_settings(body: SettingsIn, db: DB) -> None:
    db.merge(Settings(id=1, payday=body.payday))
    db.commit()


@api.get("/categories")
def list_categories(db: DB) -> list[CategoryOut]:
    return db.scalars(select(Category).order_by(Category.id)).all()


def check_name_is_free(db: Session, name: str, own_id: int | None = None) -> None:
    clash = select(Category.id).where(func.lower(Category.name) == name.lower())
    if own_id is not None:
        clash = clash.where(Category.id != own_id)
    if db.scalar(clash) is not None:
        raise HTTPException(409, f"Kategori “{name}” sudah ada.")


@api.post("/categories", status_code=201)
def create_category(body: CategoryIn, db: DB) -> CategoryOut:
    check_name_is_free(db, body.name)
    row = Category(**body.model_dump())
    db.add(row)
    db.commit()
    return row


@api.put("/categories/{category_id}")
def update_category(category_id: int, body: CategoryIn, db: DB) -> CategoryOut:
    row = get_or_404(db, Category, category_id)
    check_name_is_free(db, body.name, category_id)
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    db.commit()
    return row


@api.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: int, db: DB) -> None:
    row = get_or_404(db, Category, category_id)
    if db.scalar(select(exists().where(Pocket.category_id == category_id))):
        raise HTTPException(409, "Kategori ini masih dipakai kantong, jadi tidak bisa dihapus.")
    db.delete(row)
    db.commit()


def net_deposits(db: Session, month: str, payday: int) -> int:
    """What went into savings goals during a month, minus what was taken out."""
    rows = db.scalars(select(Deposit).where(in_months(Deposit.date, month, month, payday)))
    return sum(row.signed_amount for row in rows)


@api.get("/months/{month}")
def get_month(month: MonthKey, db: DB) -> dict:
    payday = get_payday(db)
    [figures] = load_figures(db, month, 1, payday)
    now = this_month(payday)
    savings = figures.savings(now)
    deposited = net_deposits(db, month, payday)
    row = db.get(Month, month)
    sources = (row and row.sources) or []
    if not sources and figures.income:
        sources = [{"name": "Pemasukan", "amount": figures.income}]
    return {
        "month": month,
        "start": month_start(month, payday),
        "end": month_start(shift_month(month, 1), payday) - dt.timedelta(days=1),
        "income": figures.income,
        "sources": sources,
        "total_budget": figures.total_budget,
        "total_spent": figures.total_spent,
        "savings": savings,
        "deposited": deposited,
        "available": savings - deposited,
        "finished": month < now,
        "current": month == now,
        "items": [
            {
                "pocket_id": pocket_id,
                "budgeted": pocket_id in figures.budgets,
                "budget": figures.budgets.get(pocket_id, 0),
                "spent": figures.spent.get(pocket_id, 0),
            }
            for pocket_id in sorted(figures.budgets.keys() | figures.spent.keys())
        ],
        "pending": [
            {"date": date, **RecurringOut.model_validate(row).model_dump()}
            for date, row in pending_expenses(db, month, payday)
        ],
        "transactions": [
            TransactionOut.model_validate(t) for t in month_transactions(db, month, payday)
        ],
    }


def month_transactions(db: Session, month: str, payday: int) -> list[Transaction]:
    return db.scalars(
        select(Transaction)
        .where(in_months(Transaction.date, month, month, payday))
        .order_by(Transaction.date.desc(), Transaction.id.desc())
    ).all()


@api.get("/months/{month}/export")
def export_month(month: MonthKey, db: DB) -> Response:
    """The month's expenses and pockets as an Excel workbook."""
    payday = get_payday(db)
    [figures] = load_figures(db, month, 1, payday)
    pockets = {
        pocket.id: (pocket.name, category)
        for pocket, category in db.execute(
            select(Pocket, Category.name).join(Category, Category.id == Pocket.category_id)
        )
    }
    book = Workbook()
    expenses = book.active
    expenses.title = "Pengeluaran"
    expenses.append(["Tanggal", "Untuk", "Kantong", "Kategori", "Jumlah", "Dicatat oleh"])
    for row in reversed(month_transactions(db, month, payday)):
        expenses.append([row.date, row.note, *pockets[row.pocket_id], row.amount, row.recorded_by])
    budget = book.create_sheet("Kantong")
    budget.append(["Kantong", "Kategori", "Budget", "Terpakai", "Sisa"])
    for pocket_id in sorted(figures.budgets.keys() | figures.spent.keys()):
        planned, spent = figures.budgets.get(pocket_id, 0), figures.spent.get(pocket_id, 0)
        budget.append([*pockets[pocket_id], planned, spent, planned - spent])
    for sheet in book:
        for column in "ABCDEF":
            sheet.column_dimensions[column].width = 22
        for cells in sheet.iter_rows():
            for cell in cells:
                if isinstance(cell.value, str):
                    cell.data_type = "s"  # a note starting with "=" must never run as a formula
                elif isinstance(cell.value, int):
                    cell.number_format = "#,##0"
    file = BytesIO()
    book.save(file)
    return Response(
        file.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="dompet-bulanan-{month}.xlsx"'},
    )


@api.put("/months/{month}/income", status_code=204)
def set_income(month: MonthKey, body: IncomeIn, db: DB) -> None:
    row = ensure_month(db, month)
    row.income = sum(source.amount for source in body.sources)
    row.sources = [source.model_dump() for source in body.sources]
    db.commit()


@api.get("/pockets")
def list_pockets(db: DB) -> list[PocketOut]:
    return db.scalars(select(Pocket).order_by(Pocket.category_id, Pocket.name)).all()


def find_pocket(db: Session, body: PocketIn) -> Pocket | None:
    return db.scalar(
        select(Pocket)
        .where(Pocket.category_id == body.category_id)
        .where(func.lower(Pocket.name) == body.name.lower())
    )


@api.post("/months/{month}/pockets", status_code=201)
def add_pocket(month: MonthKey, body: PocketIn, db: DB) -> PocketOut:
    """Budget a pocket for this month, reusing it if it exists from another month."""
    get_or_404(db, Category, body.category_id)
    ensure_month(db, month)
    pocket = find_pocket(db, body)
    if pocket is None:
        pocket = Pocket(name=body.name, category_id=body.category_id)
        db.add(pocket)
        db.flush()
    elif db.get(Allocation, (month, pocket.id)):
        raise HTTPException(409, f"Kantong “{pocket.name}” sudah ada di bulan ini.")
    db.add(Allocation(month=month, pocket_id=pocket.id, amount=body.amount))
    db.commit()
    return pocket


@api.put("/months/{month}/pockets/{pocket_id}")
def update_pocket(month: MonthKey, pocket_id: int, body: PocketIn, db: DB) -> PocketOut:
    """Set this month's budget. The name and category change in every month."""
    pocket = get_or_404(db, Pocket, pocket_id)
    get_or_404(db, Category, body.category_id)
    ensure_month(db, month)
    clash = find_pocket(db, body)
    if clash is not None and clash.id != pocket_id:
        raise HTTPException(409, f"Kantong “{clash.name}” sudah ada di kategori ini.")
    pocket.name = body.name
    pocket.category_id = body.category_id
    db.merge(Allocation(month=month, pocket_id=pocket_id, amount=body.amount))
    db.commit()
    return pocket


@api.delete("/months/{month}/pockets/{pocket_id}", status_code=204)
def remove_pocket(month: MonthKey, pocket_id: int, db: DB, transactions: int = 0) -> None:
    """Take a pocket and its transactions out of this month only.

    `transactions` is how many the user agreed to delete. If the other person added or
    removed one meanwhile, nothing is deleted. The pocket itself goes once nothing uses it.
    """
    ensure_month(db, month)
    allocation = db.get(Allocation, (month, pocket_id))
    spent = db.scalars(
        select(Transaction)
        .where(Transaction.pocket_id == pocket_id)
        .where(in_months(Transaction.date, month, month, get_payday(db)))
    ).all()
    if allocation is None and not spent:
        raise HTTPException(404, "Kantong ini sudah tidak ada di bulan ini.")
    if len(spent) != transactions:
        raise HTTPException(409, "Transaksi kantong ini baru saja berubah. Periksa lagi daftarnya.")
    for row in (allocation, *spent):
        if row is not None:
            db.delete(row)
    db.flush()
    in_use = [
        db.scalar(select(exists().where(model.pocket_id == pocket_id)))
        for model in (Allocation, Transaction, Recurring)
    ]
    if not any(in_use):
        db.execute(delete(Pocket).where(Pocket.id == pocket_id))
    db.commit()


@api.post("/months/{month}/transfer", status_code=204)
def transfer(month: MonthKey, body: TransferIn, db: DB) -> None:
    """Move budget from one pocket to another. The month's total stays the same."""
    if body.from_id == body.to_id:
        raise HTTPException(422, "Pilih dua kantong yang berbeda.")
    get_or_404(db, Pocket, body.to_id)
    ensure_month(db, month)
    source = get_or_404(db, Allocation, (month, body.from_id))
    if source.amount < body.amount:
        raise HTTPException(409, "Budget kantong asal tidak cukup.")
    source.amount -= body.amount
    target = db.get(Allocation, (month, body.to_id))
    if target is None:
        db.add(Allocation(month=month, pocket_id=body.to_id, amount=body.amount))
    else:
        target.amount += body.amount
    db.commit()


def write_plan(db: Session, month: str, amounts: dict[int, int], overwrite: bool) -> Month:
    """Fill a month's budgets, replacing existing ones only when told to."""
    row = ensure_month(db, month)
    if overwrite:
        db.execute(delete(Allocation).where(Allocation.month == month))
    elif db.scalar(select(exists().where(Allocation.month == month))):
        raise HTTPException(428, "Bulan tujuan sudah punya budget.")
    db.add_all(Allocation(month=month, pocket_id=p, amount=a) for p, a in amounts.items())
    return row


@api.post("/months/{month}/duplicate", status_code=204)
def duplicate_month(month: MonthKey, body: DuplicateIn, db: DB) -> None:
    """Copy income and budgets, never transactions, to another month."""
    if body.target == month:
        raise HTTPException(422, "Pilih bulan tujuan yang berbeda.")
    source = db.get(Month, month)
    budgets = db.scalars(select(Allocation).where(Allocation.month == month)).all()
    if source is None or not budgets:
        raise HTTPException(404, "Belum ada budget yang bisa disalin dari bulan ini.")

    target = write_plan(db, body.target, {b.pocket_id: b.amount for b in budgets}, body.overwrite)
    if body.overwrite or target.income == 0:  # keep an income that was already filled in
        target.income, target.sources = source.income, source.sources
    db.commit()


@api.get("/months/{month}/analytics")
def get_analytics(month: MonthKey, db: DB) -> dict:
    payday = get_payday(db)
    figures = load_figures(db, month, TREND_MONTHS, payday)
    now = this_month(payday)
    return {
        "trend": [
            {
                "month": f.month,
                "income": f.income,
                "budget": f.total_budget,
                "spent": f.total_spent,
                "savings": f.savings(now),
            }
            for f in figures
        ],
        "recommendation": recommend(figures[-RECOMMENDATION_MONTHS:], now),
    }


@api.post("/months/{month}/apply-recommendation", status_code=204)
def apply_recommendation(month: MonthKey, body: ApplyIn, db: DB) -> None:
    """Use this month's recommendation as next month's budgets."""
    payday = get_payday(db)
    advice = recommend(load_figures(db, month, RECOMMENDATION_MONTHS, payday), this_month(payday))
    if not advice["items"]:
        raise HTTPException(404, "Belum ada rekomendasi dari bulan ini.")
    amounts = {item["pocket_id"]: item["suggested"] for item in advice["items"]}
    target = write_plan(db, advice["target_month"], amounts, body.overwrite)
    source = db.get(Month, month)
    if source and target.income == 0:
        target.income, target.sources = source.income, source.sources
    db.commit()


@api.get("/transactions")
def search_transactions(
    q: Annotated[str, Query(min_length=2, max_length=120)], db: DB
) -> list[TransactionOut]:
    """Expenses from every month whose note contains the text, newest first."""
    return db.scalars(
        select(Transaction)
        .where(Transaction.note.icontains(q, autoescape=True))
        .order_by(Transaction.date.desc(), Transaction.id.desc())
        .limit(SEARCH_LIMIT)
    ).all()


@api.post("/transactions", status_code=201)
def create_transaction(body: TransactionCreate, db: DB, user: auth.CurrentUser) -> TransactionOut:
    get_or_404(db, Pocket, body.pocket_id)
    if body.recurring_id is not None:
        get_or_404(db, Recurring, body.recurring_id)
        payday = get_payday(db)
        month = month_of(body.date, payday)
        ensure_month(db, month)  # locks, so two people cannot record the same bill
        same_bill = exists().where(
            Transaction.recurring_id == body.recurring_id,
            in_months(Transaction.date, month, month, payday),
        )
        if db.scalar(select(same_bill)):
            raise HTTPException(409, "Pengeluaran rutin ini sudah dicatat bulan itu.")
    row = Transaction(**body.model_dump(), recorded_by=user.name[:100])
    db.add(row)
    db.commit()
    return row


@api.put("/transactions/{transaction_id}")
def update_transaction(transaction_id: int, body: TransactionIn, db: DB) -> TransactionOut:
    row = get_or_404(db, Transaction, transaction_id)
    get_or_404(db, Pocket, body.pocket_id)
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    db.commit()
    return row


@api.delete("/transactions/{transaction_id}", status_code=204)
def delete_transaction(transaction_id: int, db: DB) -> None:
    db.delete(get_or_404(db, Transaction, transaction_id))
    db.commit()


@api.get("/recurring")
def list_recurring(db: DB) -> list[RecurringOut]:
    return db.scalars(select(Recurring).order_by(Recurring.day, Recurring.id)).all()


@api.post("/recurring", status_code=204)
def create_recurring(body: RecurringIn, db: DB) -> None:
    get_or_404(db, Pocket, body.pocket_id)
    db.add(Recurring(**body.model_dump(), since=today()))
    db.commit()


@api.put("/recurring/{recurring_id}", status_code=204)
def update_recurring(recurring_id: int, body: RecurringIn, db: DB) -> None:
    row = get_or_404(db, Recurring, recurring_id)
    get_or_404(db, Pocket, body.pocket_id)
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    db.commit()


@api.delete("/recurring/{recurring_id}", status_code=204)
def delete_recurring(recurring_id: int, db: DB) -> None:
    """Stop offering an expense. What was already recorded stays."""
    db.delete(get_or_404(db, Recurring, recurring_id))
    db.commit()


@api.post("/recurring/record", status_code=204)
def record_due_expenses(db: DB, user: auth.CurrentUser) -> None:
    """Record every monthly expense whose date has come."""
    payday = get_payday(db)
    month = this_month(payday)
    ensure_month(db, month)  # locks, so two people cannot record the same bills
    db.add_all(
        Transaction(
            date=date,
            pocket_id=row.pocket_id,
            amount=row.amount,
            note=row.note,
            recurring_id=row.id,
            recorded_by=user.name[:100],
        )
        for date, row in pending_expenses(db, month, payday)
        if date <= today()
    )
    db.commit()


@api.get("/goals")
def list_goals(db: DB) -> list[GoalOut]:
    deposits: dict[int, list[Deposit]] = {}
    for deposit in db.scalars(select(Deposit).order_by(Deposit.date.desc(), Deposit.id.desc())):
        deposits.setdefault(deposit.goal_id, []).append(deposit)
    return [
        GoalOut(
            id=goal.id,
            name=goal.name,
            target=goal.target,
            target_date=goal.target_date,
            milestones=goal.milestones,
            saved=sum(deposit.signed_amount for deposit in deposits.get(goal.id, [])),
            deposits=deposits.get(goal.id, []),
        )
        for goal in db.scalars(select(Goal).order_by(Goal.id))
    ]


@api.post("/goals", status_code=204)
def create_goal(body: GoalIn, db: DB) -> None:
    db.add(Goal(**body.model_dump()))
    db.commit()


@api.put("/goals/{goal_id}", status_code=204)
def update_goal(goal_id: int, body: GoalIn, db: DB) -> None:
    row = get_or_404(db, Goal, goal_id)
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    db.commit()


@api.delete("/goals/{goal_id}", status_code=204)
def delete_goal(goal_id: int, db: DB) -> None:
    """Delete a goal together with its deposits."""
    row = get_or_404(db, Goal, goal_id)
    db.execute(delete(Deposit).where(Deposit.goal_id == goal_id))
    db.delete(row)
    db.commit()


def available_to_save(db: Session, month: str, payday: int) -> int | None:
    """What a month has left for savings, or None for a month from before the app was used.

    Savings that already existed are recorded in such a month: past, and without income.
    """
    [figures] = load_figures(db, month, 1, payday)
    now = this_month(payday)
    if month < now and figures.income == 0:
        return None
    return figures.savings(now) - net_deposits(db, month, payday)


@contextmanager
def changing_deposits(db: Session, goal_id: int, *dates: dt.date) -> Iterator[None]:
    """Commit a change to deposits, unless it uses money that is not there.

    A goal cannot go below zero, and a month cannot save more than it has left. A month
    that is already over its limit can still be brought closer to it. The locks keep two
    people from passing these checks at the same time.
    """
    payday = get_payday(db)
    months = sorted({month_of(date, payday) for date in dates})
    db.get(Goal, goal_id, with_for_update=True)
    for month in months:
        ensure_month(db, month)
    before = {month: available_to_save(db, month, payday) for month in months}
    yield
    db.flush()
    rows = db.scalars(select(Deposit).where(Deposit.goal_id == goal_id))
    if sum(row.signed_amount for row in rows) < 0:
        raise HTTPException(409, "Saldo tabungan tidak cukup.")
    for month, limit in before.items():
        if limit is None:
            continue
        left = available_to_save(db, month, payday)
        if left < 0 and left < limit:
            raise HTTPException(
                409, f"Melebihi uang yang bisa ditabung, yaitu {rupiah(max(0, limit))}."
            )
    db.commit()


@api.post("/goals/{goal_id}/deposits", status_code=204)
def create_deposit(goal_id: int, body: DepositIn, db: DB) -> None:
    get_or_404(db, Goal, goal_id)
    with changing_deposits(db, goal_id, body.date):
        db.add(Deposit(goal_id=goal_id, **body.model_dump()))


@api.put("/deposits/{deposit_id}", status_code=204)
def update_deposit(deposit_id: int, body: DepositIn, db: DB) -> None:
    row = get_or_404(db, Deposit, deposit_id)
    with changing_deposits(db, row.goal_id, row.date, body.date):
        for key, value in body.model_dump().items():
            setattr(row, key, value)


@api.delete("/deposits/{deposit_id}", status_code=204)
def delete_deposit(deposit_id: int, db: DB) -> None:
    row = get_or_404(db, Deposit, deposit_id)
    with changing_deposits(db, row.goal_id, row.date):
        db.delete(row)


app.include_router(auth.router)
app.include_router(api)
