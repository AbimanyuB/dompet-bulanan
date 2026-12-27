"""Pure budgeting maths: month arithmetic, savings and next-month recommendations."""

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

    for category_id in sorted(selected.budgets.keys() | selected.spent.keys()):
        budget = selected.budgets.get(category_id, 0)
        spent = selected.spent.get(category_id, 0)
        past = [
            m.spent.get(category_id, 0)
            for m in finished
            if category_id in m.budgets or category_id in m.spent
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
                "category_id": category_id,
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
