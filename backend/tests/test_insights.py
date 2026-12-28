import datetime as dt

import pytest

from insights import MonthFigures, month_of, month_start, occurrence, recommend, shift_month

NOW = "2026-12"


def figures(month, budget, spent, income=0):
    return MonthFigures(month, income, {1: budget}, {1: spent} if spent else {})


def only_item(*history):
    [item] = recommend(list(history), NOW)["items"]
    return item["action"], item["suggested"]


def test_shift_month_crosses_years():
    assert shift_month("2026-12", 1) == "2027-01"
    assert shift_month("2026-01", -2) == "2025-11"


def test_overspending_raises_the_budget():
    assert only_item(figures("2026-11", 1_000_000, 1_200_000)) == ("increase", 1_260_000)


def test_consistent_underspending_lowers_the_budget():
    history = [figures(m, 1_000_000, 400_000) for m in ("2026-09", "2026-10", "2026-11")]
    assert only_item(*history) == ("decrease", 420_000)


def test_a_fitting_budget_is_kept():
    assert only_item(figures("2026-11", 1_000_000, 930_000)) == ("keep", 1_000_000)


def test_early_month_never_looks_like_underspending():
    assert only_item(figures(NOW, 1_000_000, 50_000)) == ("keep", 1_000_000)


def test_month_in_progress_can_still_raise():
    past = figures("2026-11", 1_000_000, 900_000)
    assert only_item(past, figures(NOW, 1_000_000, 1_500_000)) == ("increase", 1_580_000)


def test_savings_gap_against_target():
    result = recommend([figures("2026-11", 900_000, 880_000, income=1_000_000)], NOW)
    assert result["projected_savings"] == 100_000
    assert (result["savings_target"], result["savings_gap"]) == (200_000, 100_000)


@pytest.mark.parametrize("payday", [1, 5, 15, 16, 25, 28])
def test_every_date_belongs_to_exactly_the_month_that_spans_it(payday):
    for offset in range(800):
        date = dt.date(2027, 1, 1) + dt.timedelta(days=offset)
        month = month_of(date, payday)
        assert month_start(month, payday) <= date < month_start(shift_month(month, 1), payday)


@pytest.mark.parametrize("payday", [1, 10, 25, 28])
@pytest.mark.parametrize("day", [1, 9, 10, 27, 28, 31])
def test_monthly_expense_falls_inside_its_month(payday, day):
    for number in range(1, 13):
        month = f"2027-{number:02d}"
        date = occurrence(month, payday, day)
        assert month_of(date, payday) == month
        assert date.day == day or (date + dt.timedelta(days=1)).day == 1
