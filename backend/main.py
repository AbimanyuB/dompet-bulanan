"""Dompet Bulanan API. Every route except sign-in requires an allowlisted session."""

import datetime as dt
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Path, Request
from fastapi.responses import JSONResponse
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
    Transaction,
    get_session,
    init_db,
)
from insights import MonthFigures, recommend, shift_month

TIMEZONE = ZoneInfo("Asia/Jakarta")
TREND_MONTHS = 6
RECOMMENDATION_MONTHS = 3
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


class TransactionOut(TransactionIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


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


class DepositOut(DepositIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class GoalOut(GoalIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    saved: int
    deposits: list[DepositOut]


class IncomeIn(BaseModel):
    income: Rupiah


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


def this_month() -> str:
    return dt.datetime.now(TIMEZONE).strftime("%Y-%m")


def month_range(month: str) -> tuple[dt.date, dt.date]:
    return dt.date.fromisoformat(f"{month}-01"), dt.date.fromisoformat(
        f"{shift_month(month, 1)}-01"
    )


def in_month(month: str):
    start, end = month_range(month)
    return (Transaction.date >= start) & (Transaction.date < end)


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


def load_figures(db: Session, last: str, count: int) -> list[MonthFigures]:
    """Income, budgets and spending for the `count` months ending at `last`."""
    keys = [shift_month(last, -i) for i in reversed(range(count))]
    figures = {key: MonthFigures(key) for key in keys}
    for row in db.scalars(select(Month).where(Month.month.in_(keys))):
        figures[row.month].income = row.income
    for row in db.scalars(select(Allocation).where(Allocation.month.in_(keys))):
        figures[row.month].budgets[row.pocket_id] = row.amount
    rows = db.execute(
        select(Transaction.date, Transaction.pocket_id, func.sum(Transaction.amount))
        .where(Transaction.date >= month_range(keys[0])[0])
        .where(Transaction.date < month_range(last)[1])
        .group_by(Transaction.date, Transaction.pocket_id)
    )
    for date, pocket_id, total in rows:
        spent = figures[date.strftime("%Y-%m")].spent
        spent[pocket_id] = spent.get(pocket_id, 0) + int(total)
    return list(figures.values())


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


@api.get("/months/{month}")
def get_month(month: MonthKey, db: DB) -> dict:
    [figures] = load_figures(db, month, 1)
    transactions = db.scalars(
        select(Transaction)
        .where(in_month(month))
        .order_by(Transaction.date.desc(), Transaction.id.desc())
    )
    return {
        "month": month,
        "income": figures.income,
        "total_budget": figures.total_budget,
        "total_spent": figures.total_spent,
        "savings": figures.savings(this_month()),
        "finished": month < this_month(),
        "items": [
            {
                "pocket_id": pocket_id,
                "budgeted": pocket_id in figures.budgets,
                "budget": figures.budgets.get(pocket_id, 0),
                "spent": figures.spent.get(pocket_id, 0),
            }
            for pocket_id in sorted(figures.budgets.keys() | figures.spent.keys())
        ],
        "transactions": [TransactionOut.model_validate(t) for t in transactions],
    }


@api.put("/months/{month}/income", status_code=204)
def set_income(month: MonthKey, body: IncomeIn, db: DB) -> None:
    ensure_month(db, month).income = body.income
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
def remove_pocket(month: MonthKey, pocket_id: int, db: DB) -> None:
    """Take a pocket out of this month, and delete it once nothing refers to it."""
    db.delete(get_or_404(db, Allocation, (month, pocket_id)))
    db.flush()
    in_use = exists().where(Allocation.pocket_id == pocket_id) | exists().where(
        Transaction.pocket_id == pocket_id
    )
    if not db.scalar(select(in_use)):
        db.execute(delete(Pocket).where(Pocket.id == pocket_id))
    db.commit()


@api.post("/months/{month}/duplicate", status_code=204)
def duplicate_month(month: MonthKey, body: DuplicateIn, db: DB) -> None:
    """Copy income and budgets, never transactions, to another month."""
    if body.target == month:
        raise HTTPException(422, "Pilih bulan tujuan yang berbeda.")
    source = db.get(Month, month)
    budgets = db.scalars(select(Allocation).where(Allocation.month == month)).all()
    if source is None or not budgets:
        raise HTTPException(404, "Belum ada budget yang bisa disalin dari bulan ini.")

    target = ensure_month(db, body.target)
    if body.overwrite:
        db.execute(delete(Allocation).where(Allocation.month == body.target))
        target.income = source.income
    elif db.scalar(select(exists().where(Allocation.month == body.target))):
        raise HTTPException(428, "Bulan tujuan sudah punya budget.")
    elif target.income == 0:  # keep an income that was already filled in
        target.income = source.income
    db.add_all(
        Allocation(month=body.target, pocket_id=b.pocket_id, amount=b.amount) for b in budgets
    )
    db.commit()


@api.get("/months/{month}/analytics")
def get_analytics(month: MonthKey, db: DB) -> dict:
    figures = load_figures(db, month, TREND_MONTHS)
    today = this_month()
    return {
        "trend": [
            {
                "month": f.month,
                "income": f.income,
                "budget": f.total_budget,
                "spent": f.total_spent,
                "savings": f.savings(today),
            }
            for f in figures
        ],
        "recommendation": recommend(figures[-RECOMMENDATION_MONTHS:], today),
    }


@api.post("/transactions", status_code=201)
def create_transaction(body: TransactionIn, db: DB) -> TransactionOut:
    get_or_404(db, Pocket, body.pocket_id)
    row = Transaction(**body.model_dump())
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
            saved=sum(deposit.amount for deposit in deposits.get(goal.id, [])),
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


@api.post("/goals/{goal_id}/deposits", status_code=204)
def create_deposit(goal_id: int, body: DepositIn, db: DB) -> None:
    get_or_404(db, Goal, goal_id)
    db.add(Deposit(goal_id=goal_id, **body.model_dump()))
    db.commit()


@api.put("/deposits/{deposit_id}", status_code=204)
def update_deposit(deposit_id: int, body: DepositIn, db: DB) -> None:
    row = get_or_404(db, Deposit, deposit_id)
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    db.commit()


@api.delete("/deposits/{deposit_id}", status_code=204)
def delete_deposit(deposit_id: int, db: DB) -> None:
    db.delete(get_or_404(db, Deposit, deposit_id))
    db.commit()


app.include_router(auth.router)
app.include_router(api)
