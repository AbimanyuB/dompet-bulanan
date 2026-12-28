"""Pure budgeting maths: budget months, savings and next-month recommendations."""

import calendar
import datetime as dt
from dataclasses import dataclass, field

ROUND_TO = 10_000
BUFFER_PERCENT = 5
KEEP_WITHIN_PERCENT = 10
SAVINGS_TARGET_PERCENT = 20


@dataclass
class MonthFigures:
    month: str
    income: int = 0
    budgets: dict[int, int] = field(default_factory=dict)
    spent: dict[int, int] = field(default_factory=dict)

    @property
    def total_budget(self) -> int:
        return sum(self.budgets.values())

    @property
    def total_spent(self) -> int:
        return sum(self.spent.values())

    def savings(self, current_month: str) -> int:
        """Income left after spending.

        Until the month is over, unspent budget still counts as committed, so the
        figure is what remains if every category uses its full budget.
        """
        if self.month < current_month:
            return self.income - self.total_spent
        committed = sum(
            max(self.budgets.get(c, 0), self.spent.get(c, 0))
            for c in self.budgets.keys() | self.spent.keys()
        )
        return self.income - committed


def shift_month(month: str, offset: int) -> str:
    year, number = map(int, month.split("-"))
    index = year * 12 + number - 1 + offset
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def month_start(month: str, payday: int) -> dt.date:
    """First day of a budget month, which runs from payday to payday.

    It is named after the calendar month holding most of its days: with payday 25,
    "2027-01" runs from 25 December to 24 January.
    """
    return on_day(month if payday <= 15 else shift_month(month, -1), payday)


def month_of(date: dt.date, payday: int) -> str:
    """The budget month a date belongs to."""
    month = date.strftime("%Y-%m")
    if payday <= 15:
        return month if date.day >= payday else shift_month(month, -1)
    return shift_month(month, 1) if date.day >= payday else month


def on_day(month: str, day: int) -> dt.date:
    """A day in a calendar month, or its last day if the month is shorter."""
    year, number = map(int, month.split("-"))
    return dt.date(year, number, min(day, calendar.monthrange(year, number)[1]))


def occurrence(month: str, payday: int, day: int) -> dt.date:
    """The date on which a monthly expense falls within a budget month."""
    start = month_start(month, payday)
    first = start.strftime("%Y-%m")
    return on_day(first if day >= payday else shift_month(first, 1), day)


def rupiah(amount: int) -> str:
    return "Rp" + f"{amount:,}".replace(",", ".")


def _with_buffer(amount: int) -> int:
    """Add the buffer, then round up to the next ROUND_TO."""
    return -(-amount * (100 + BUFFER_PERCENT) // (100 * ROUND_TO)) * ROUND_TO


def recommend(history: list[MonthFigures], current_month: str) -> dict:
    """Suggest next month's budget from up to three months; the last one is selected.

    Only finished months feed the average, because a month in progress always looks
    underspent. The month in progress can raise a suggestion, never lower it.
    """
    selected = history[-1]
    finished = [m for m in history if m.month < current_month and m.spent]
    in_progress = selected.month >= current_month
    items = []

    for pocket_id in sorted(selected.budgets.keys() | selected.spent.keys()):
        budget = selected.budgets.get(pocket_id, 0)
        spent = selected.spent.get(pocket_id, 0)
        past = [
            m.spent.get(pocket_id, 0)
            for m in finished
            if pocket_id in m.budgets or pocket_id in m.spent
        ]
        average = sum(past) // len(past) if past else None
        need = budget if average is None else average
        if in_progress:
            need = max(need, spent)

        suggested = _with_buffer(need)
        if need <= budget and (budget - suggested) * 100 <= budget * KEEP_WITHIN_PERCENT:
            suggested = budget

        if suggested > budget:
            action = "increase"
            if spent > budget:
                reason = f"Bulan ini lewat {rupiah(spent - budget)} dari budget."
            else:
                reason = f"Rata-rata pengeluaran {rupiah(need)}, budget sekarang terlalu mepet."
        elif suggested < budget:
            action = "decrease"
            reason = f"Rata-rata terpakai hanya {rupiah(need)}, sisanya bisa ditabung."
        else:
            action = "keep"
            reason = (
                "Belum ada bulan selesai untuk dibandingkan."
                if average is None
                else "Budget sudah sesuai dengan pemakaian."
            )
        items.append(
            {
                "pocket_id": pocket_id,
                "budget": budget,
                "suggested": suggested,
                "action": action,
                "reason": reason,
            }
        )

    total = sum(item["suggested"] for item in items)
    target = selected.income * SAVINGS_TARGET_PERCENT // 100
    projected = selected.income - total
    return {
        "target_month": shift_month(selected.month, 1),
        "months_used": [m.month for m in finished],
        "in_progress": in_progress,
        "items": items,
        "income": selected.income,
        "total_suggested": total,
        "projected_savings": projected,
        "savings_target": target,
        "savings_gap": max(0, target - projected),
    }
