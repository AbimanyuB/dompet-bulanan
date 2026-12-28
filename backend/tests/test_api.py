import datetime as dt
from io import BytesIO

import pytest
from openpyxl import load_workbook

import auth
import main


@pytest.fixture(autouse=True)
def pockets(client):
    """Pockets 1 to 3, one per category, created in a month the tests do not use."""
    for number in (1, 2, 3):
        body = {"name": f"Kantong {number}", "category_id": number, "amount": 1}
        response = client.post("/api/months/2030-01/pockets", json=body)
        assert response.json()["id"] == number


def spend(client, amount, pocket_id=1, date="2026-12-05", note="Belanja"):
    body = {"date": date, "pocket_id": pocket_id, "amount": amount, "note": note}
    response = client.post("/api/transactions", json=body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def budget(client, amount, pocket_id=1, month="2026-12"):
    url = f"/api/months/{month}/pockets/{pocket_id}"
    body = {"name": f"Kantong {pocket_id}", "category_id": pocket_id, "amount": amount}
    assert client.put(url, json=body).status_code == 200


def income(client, amount, month="2026-12"):
    body = {"sources": [{"name": "Gaji", "amount": amount}]}
    assert client.put(f"/api/months/{month}/income", json=body).status_code == 204


def test_month_summary_adds_up(client):
    income(client, 10_000_000)
    budget(client, 2_000_000, 1)
    budget(client, 1_000_000, 2)
    spend(client, 500_000, 1)
    spend(client, 1_200_000, 2)
    spend(client, 50_000, 3)  # spending without a budget must still be visible
    spend(client, 999, 1, date="2026-11-30")
    spend(client, 999, 1, date="2027-01-01")

    month = client.get("/api/months/2026-12").json()
    assert (month["total_budget"], month["total_spent"]) == (3_000_000, 1_750_000)
    assert month["savings"] == 10_000_000 - 2_000_000 - 1_200_000 - 50_000
    assert month["items"][2] == {
        "pocket_id": 3, "budgeted": False, "budget": 0, "spent": 50_000,
    }  # fmt: skip
    assert len(month["transactions"]) == 3


def test_budget_is_replaced_not_added(client):
    budget(client, 100)
    budget(client, 250)
    assert client.get("/api/months/2026-12").json()["total_budget"] == 250
    assert client.delete("/api/months/2026-12/pockets/1").status_code == 204
    assert client.get("/api/months/2026-12").json()["items"] == []


def test_duplicate_copies_the_plan_but_not_transactions(client):
    income(client, 5_000_000)
    budget(client, 1_000_000)
    spend(client, 300_000)
    url = "/api/months/2026-12/duplicate"
    assert client.post(url, json={"target": "2027-01"}).status_code == 204
    copy = client.get("/api/months/2027-01").json()
    assert (copy["income"], copy["total_budget"], copy["total_spent"]) == (5_000_000, 1_000_000, 0)


def test_duplicate_only_overwrites_when_told_to(client):
    budget(client, 1_000_000)
    budget(client, 7, 2, month="2027-01")
    url = "/api/months/2026-12/duplicate"
    assert client.post(url, json={"target": "2027-01"}).status_code == 428
    assert client.get("/api/months/2027-01").json()["total_budget"] == 7
    assert client.post(url, json={"target": "2027-01", "overwrite": True}).status_code == 204
    assert client.get("/api/months/2027-01").json()["total_budget"] == 1_000_000


def test_duplicate_keeps_income_already_entered(client):
    income(client, 5_000_000)
    budget(client, 1_000_000)
    income(client, 6_000_000, month="2027-01")
    url = "/api/months/2026-12/duplicate"
    assert client.post(url, json={"target": "2027-01"}).status_code == 204
    copy = client.get("/api/months/2027-01").json()
    assert (copy["income"], copy["total_budget"]) == (6_000_000, 1_000_000)


def test_duplicate_rejects_empty_source_and_same_month(client):
    url = "/api/months/2026-12/duplicate"
    assert client.post(url, json={"target": "2027-01"}).status_code == 404
    assert client.post(url, json={"target": "2026-12"}).status_code == 422


def test_transaction_edit_and_delete(client):
    transaction_id = spend(client, 100)
    url = f"/api/transactions/{transaction_id}"
    body = {"date": "2026-12-06", "pocket_id": 2, "amount": 200, "note": " Kopi "}
    assert client.put(url, json=body).json()["note"] == "Kopi"
    assert client.get("/api/months/2026-12").json()["items"][0]["spent"] == 200
    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 404


def test_invalid_input_is_rejected(client):
    good = {"date": "2026-12-06", "pocket_id": 1, "amount": 1, "note": "x"}
    for bad in ({"amount": 0}, {"amount": -5}, {"amount": 10**13}, {"note": "  "}, {"date": "x"}):
        assert client.post("/api/transactions", json=good | bad).status_code == 422, bad
    assert client.post("/api/transactions", json=good | {"pocket_id": 999}).status_code == 404
    assert client.get("/api/months/2026-13").status_code == 422
    assert (
        client.put(
            "/api/months/2026-12/pockets/999", json={"name": "x", "category_id": 1, "amount": 1}
        ).status_code
        == 404
    )


def test_category_lifecycle(client):
    assert len(client.get("/api/categories").json()) == 8
    body = {"name": "Anak", "icon": "baby", "color": "rose"}
    category_id = client.post("/api/categories", json=body).json()["id"]
    assert client.post("/api/categories", json=body | {"name": "ANAK"}).status_code == 409
    url = f"/api/categories/{category_id}"
    assert client.put(url, json=body | {"color": "sky"}).json()["color"] == "sky"
    pocket = {"name": "Popok", "category_id": category_id, "amount": 5}
    pocket_id = client.post("/api/months/2026-12/pockets", json=pocket).json()["id"]
    assert client.delete(url).status_code == 409
    client.delete(f"/api/months/2026-12/pockets/{pocket_id}")
    assert client.delete(url).status_code == 204


def test_pockets_share_a_category_but_not_a_name(client):
    url = "/api/months/2026-12/pockets"
    cooking = {"name": "Masak mingguan", "category_id": 1, "amount": 500}
    first = client.post(url, json=cooking).json()
    assert client.post(url, json=cooking | {"name": "Jajan"}).status_code == 201
    assert client.post(url, json=cooking | {"name": "MASAK mingguan"}).status_code == 409
    # The same pocket in another month is the same pocket, not a copy.
    other = client.post("/api/months/2027-01/pockets", json=cooking).json()
    assert other["id"] == first["id"]
    rename = cooking | {"name": "jajan"}
    assert client.put(f"{url}/{first['id']}", json=rename).status_code == 409
    assert client.get("/api/months/2026-12").json()["total_budget"] == 1000


def test_removing_a_pocket_takes_only_this_months_transactions(client):
    url = "/api/months/2026-12/pockets"
    body = {"name": "Kado", "category_id": 1, "amount": 500}
    pocket_id = client.post(url, json=body).json()["id"]
    names = lambda: [p["name"] for p in client.get("/api/pockets").json()]
    spend(client, 100, pocket_id)
    spend(client, 200, pocket_id, date="2026-12-31")
    spend(client, 7, pocket_id, date="2026-11-30")
    spend(client, 9, 2)
    # Only what was shown and agreed to is deleted.
    for agreed in ("", "?transactions=1", "?transactions=3"):
        assert client.delete(f"{url}/{pocket_id}{agreed}").status_code == 409
    assert month(client)["total_spent"] == 309
    assert client.delete(f"{url}/{pocket_id}?transactions=2").status_code == 204
    assert (month(client)["total_spent"], month(client)["total_budget"]) == (9, 0)
    assert client.delete(f"{url}/{pocket_id}").status_code == 404
    assert month(client, "2026-11")["total_spent"] == 7
    assert "Kado" in names()
    # Works without a budget too, and the last use takes the pocket with it.
    november = f"/api/months/2026-11/pockets/{pocket_id}?transactions=1"
    assert client.delete(november).status_code == 204
    assert "Kado" not in names()


def test_savings_goal_lifecycle(client):
    income(client, 1000)
    goal = {
        "name": "Dana darurat",
        "target": 1000,
        "target_date": "2027-06-30",
        "milestones": [{"name": "Setengah", "amount": 500}, {"name": "Awal", "amount": 100}],
    }
    assert client.post("/api/goals", json=goal).status_code == 204
    [saved] = client.get("/api/goals").json()
    assert [m["name"] for m in saved["milestones"]] == ["Awal", "Setengah"]
    url = f"/api/goals/{saved['id']}"
    deposit = {"date": "2026-12-05", "amount": 300, "note": "Gaji"}
    assert client.post(f"{url}/deposits", json=deposit).status_code == 204
    client.post(f"{url}/deposits", json=deposit | {"date": "2026-12-06", "amount": 50})
    [saved] = client.get("/api/goals").json()
    assert saved["saved"] == 350
    newest = saved["deposits"][0]
    assert newest["amount"] == 50
    client.put(f"/api/deposits/{newest['id']}", json=deposit | {"amount": 70})
    assert client.get("/api/goals").json()[0]["saved"] == 370
    client.delete(f"/api/deposits/{newest['id']}")
    assert client.get("/api/goals").json()[0]["saved"] == 300
    # Savings never count as spending.
    assert client.get("/api/months/2026-12").json()["total_spent"] == 0
    assert client.put(url, json=goal | {"target": 400}).status_code == 422
    assert client.post("/api/goals/999/deposits", json=deposit).status_code == 404
    assert client.delete(url).status_code == 204
    assert client.get("/api/goals").json() == []


def test_analytics_uses_actual_spending_for_finished_months(client):
    income(client, 1_000_000, "2026-11")
    budget(client, 800_000, month="2026-11")
    spend(client, 300_000, date="2026-11-10")
    data = client.get("/api/months/2026-11/analytics").json()
    assert data["trend"][0]["month"] == "2026-06"
    assert data["trend"][-1]["savings"] == 700_000
    assert data["recommendation"]["target_month"] == "2026-12"


def month(client, key="2026-12"):
    return client.get(f"/api/months/{key}").json()


def make_goal(client):
    goal = {"name": "Darurat", "target": 10_000, "target_date": None, "milestones": []}
    assert client.post("/api/goals", json=goal).status_code == 204
    return f"/api/goals/{client.get('/api/goals').json()[-1]['id']}/deposits"


def test_deposits_use_up_what_can_be_saved(client):
    income(client, 1000)
    budget(client, 400)
    url = make_goal(client)
    deposit = {"date": "2026-12-05", "amount": 250, "note": "Setoran"}
    assert client.post(url, json=deposit).status_code == 204
    client.post(url, json=deposit | {"date": "2026-11-05"})  # another month's money
    data = month(client)
    assert (data["savings"], data["deposited"], data["available"]) == (600, 250, 350)
    client.post(url, json=deposit | {"amount": 100, "withdrawal": True})
    assert (month(client)["deposited"], month(client)["available"]) == (150, 450)


def test_a_goal_never_goes_below_zero(client):
    income(client, 1000)
    url = make_goal(client)
    deposit = {"date": "2026-12-05", "amount": 100, "note": "Setoran"}
    take = deposit | {"withdrawal": True}
    assert client.post(url, json=take).status_code == 409
    client.post(url, json=deposit)
    assert client.post(url, json=take | {"amount": 101}).status_code == 409
    assert client.post(url, json=take | {"amount": 60}).status_code == 204
    [goal] = client.get("/api/goals").json()
    assert goal["saved"] == 40
    deposit_id = next(d["id"] for d in goal["deposits"] if not d["withdrawal"])
    assert client.delete(f"/api/deposits/{deposit_id}").status_code == 409
    changed = client.put(f"/api/deposits/{deposit_id}", json=deposit | {"amount": 59})
    assert changed.status_code == 409
    assert client.get("/api/goals").json()[0]["saved"] == 40


def test_deposits_cannot_exceed_what_the_month_has_left(client):
    income(client, 1000)
    budget(client, 300)
    spend(client, 100)
    url = make_goal(client)
    deposit = {"date": "2026-12-05", "amount": 701, "note": "Setoran"}
    refused = client.post(url, json=deposit)
    assert refused.status_code == 409
    assert "Rp700" in refused.json()["detail"]
    assert month(client)["deposited"] == 0
    assert client.post(url, json=deposit | {"amount": 700}).status_code == 204
    assert month(client)["available"] == 0
    assert client.post(url, json=deposit | {"amount": 1}).status_code == 409
    # Next month has no income yet, so it has nothing to save either.
    assert client.post(url, json=deposit | {"date": "2027-01-05"}).status_code == 409
    [saved] = client.get("/api/goals").json()[0]["deposits"]
    one = f"/api/deposits/{saved['id']}"
    assert client.put(one, json=deposit | {"date": "2027-01-05", "amount": 5}).status_code == 409
    # Spending later can push the month over; a deposit may then shrink but not grow.
    spend(client, 500)
    assert month(client)["available"] == -300
    assert client.put(one, json=deposit | {"amount": 701}).status_code == 409
    assert client.put(one, json=deposit | {"amount": 600}).status_code == 204
    assert month(client)["available"] == -200
    # Taking money out helps; undoing that would make it worse again.
    client.post(url, json=deposit | {"amount": 50, "withdrawal": True})
    taken = next(d for d in client.get("/api/goals").json()[0]["deposits"] if d["withdrawal"])
    assert client.delete(f"/api/deposits/{taken['id']}").status_code == 409


def test_savings_from_before_the_app_are_not_limited(client):
    income(client, 1000)
    url = make_goal(client)
    old = {"date": "2026-10-05", "amount": 9000, "note": "Saldo awal"}
    assert client.post(url, json=old).status_code == 204
    assert client.get("/api/goals").json()[0]["saved"] == 9000
    assert month(client)["available"] == 1000


def test_income_sources_add_up_and_are_copied(client):
    sources = [{"name": "Gaji", "amount": 700}, {"name": "Bonus", "amount": 300}]
    url = "/api/months/2026-12/income"
    assert client.put(url, json={"sources": sources}).status_code == 204
    assert (month(client)["income"], month(client)["sources"]) == (1000, sources)
    budget(client, 10)
    client.post("/api/months/2026-12/duplicate", json={"target": "2027-01"})
    assert month(client, "2027-01")["sources"] == sources
    client.put(url, json={"sources": []})
    assert (month(client)["income"], month(client)["sources"]) == (0, [])


def test_transfer_keeps_the_total(client):
    budget(client, 500, 1)
    budget(client, 100, 2)
    url = "/api/months/2026-12/transfer"
    body = {"from_id": 1, "to_id": 2, "amount": 150}
    assert client.post(url, json=body).status_code == 204
    assert client.post(url, json=body | {"to_id": 3, "amount": 50}).status_code == 204
    budgets = {i["pocket_id"]: i["budget"] for i in month(client)["items"]}
    assert budgets == {1: 300, 2: 250, 3: 50}
    assert client.post(url, json=body | {"amount": 301}).status_code == 409
    assert client.post(url, json=body | {"to_id": 1}).status_code == 422
    assert client.post(url, json=body | {"to_id": 999}).status_code == 404


def test_recommendation_becomes_next_months_budget(client):
    income(client, 5_000_000)
    budget(client, 100_000)
    spend(client, 200_000)
    url = "/api/months/2026-12/apply-recommendation"
    assert client.post(url, json={}).status_code == 204
    assert month(client, "2027-01")["total_budget"] == 210_000
    assert month(client, "2027-01")["income"] == 5_000_000
    income(client, 7, month="2027-01")
    assert client.post(url, json={}).status_code == 428
    assert client.post(url, json={"overwrite": True}).status_code == 204
    assert month(client, "2027-01")["income"] == 7
    assert client.post("/api/months/2026-03/apply-recommendation", json={}).status_code == 404


def test_transactions_remember_who_recorded_them(client):
    transaction_id = spend(client, 100)
    client.cookies.set(
        auth.COOKIE, auth.serializer.dumps({"email": "two@example.com", "name": "Two"})
    )
    body = {"date": "2026-12-05", "pocket_id": 1, "amount": 150, "note": "Belanja"}
    client.put(f"/api/transactions/{transaction_id}", json=body)
    spend(client, 200)
    assert [(t["amount"], t["recorded_by"]) for t in month(client)["transactions"]] == [
        (200, "Two"),
        (150, "One"),
    ]


def test_recurring_expense_is_offered_once_a_month(client, monkeypatch):
    bill = {"day": 20, "pocket_id": 1, "amount": 300, "note": "Wifi"}
    assert client.post("/api/recurring", json=bill).status_code == 204
    client.post("/api/recurring", json=bill | {"day": 1, "note": "Sewa"})
    # Set up on 15 December: the 1st has passed, so rent starts in January.
    assert [(p["note"], p["date"]) for p in month(client)["pending"]] == [("Wifi", "2026-12-20")]
    client.post("/api/recurring/record")
    assert month(client)["transactions"] == []  # not due yet

    monkeypatch.setattr(main, "today", lambda: dt.date(2026, 12, 21))
    client.post("/api/recurring/record")
    client.post("/api/recurring/record")
    [recorded] = month(client)["transactions"]
    assert (recorded["note"], recorded["date"]) == ("Wifi", "2026-12-20")
    assert month(client)["pending"] == []
    again = {k: recorded[k] for k in ("pocket_id", "amount", "note", "date", "recurring_id")}
    assert client.post("/api/transactions", json=again).status_code == 409

    monkeypatch.setattr(main, "today", lambda: dt.date(2027, 1, 2))
    assert [p["note"] for p in month(client, "2027-01")["pending"]] == ["Sewa", "Wifi"]
    assert month(client)["pending"] == []
    assert client.delete(f"/api/recurring/{recorded['recurring_id']}").status_code == 204
    assert month(client)["transactions"][0]["recurring_id"] is None


def test_pocket_of_a_recurring_expense_is_kept(client):
    budget(client, 10)
    client.delete("/api/months/2030-01/pockets/1")
    client.post("/api/recurring", json={"day": 5, "pocket_id": 1, "amount": 3, "note": "Sewa"})
    assert client.delete("/api/months/2026-12/pockets/1").status_code == 204
    assert 1 in [p["id"] for p in client.get("/api/pockets").json()]


def test_month_follows_payday(client):
    spend(client, 1, date="2026-12-24")
    spend(client, 20, date="2026-12-25")
    spend(client, 300, date="2027-01-24")
    assert client.put("/api/settings", json={"payday": 25}).status_code == 204
    january = month(client, "2027-01")
    assert (january["start"], january["end"]) == ("2026-12-25", "2027-01-24")
    assert january["total_spent"] == 320
    assert (month(client)["total_spent"], month(client)["current"]) == (1, True)
    trend = client.get("/api/months/2027-01/analytics").json()["trend"]
    assert [point["spent"] for point in trend[-2:]] == [1, 320]
    client.put("/api/settings", json={"payday": 1})
    assert month(client)["total_spent"] == 21
    assert client.put("/api/settings", json={"payday": 29}).status_code == 422


def test_search_covers_every_month(client):
    spend(client, 1, note="Servis motor", date="2025-03-01")
    spend(client, 2, note="servis AC")
    spend(client, 3, note="Diskon 50%")
    found = lambda q: [t["amount"] for t in client.get("/api/transactions", params={"q": q}).json()]
    assert found("SERVIS") == [2, 1]
    assert found("0%") == [3]
    assert found("%%") == []


def test_export_opens_in_excel_without_running_formulas(client):
    budget(client, 500)
    spend(client, 120, note='=HYPERLINK("http://x")')
    response = client.get("/api/months/2026-12/export")
    assert "dompet-bulanan-2026-12.xlsx" in response.headers["content-disposition"]
    book = load_workbook(BytesIO(response.content))
    row = book["Pengeluaran"][2]
    assert (row[1].value, row[1].data_type) == ('=HYPERLINK("http://x")', "s")
    assert (row[2].value, row[4].value, row[5].value) == ("Kantong 1", 120, "One")
    assert [cell.value for cell in book["Kantong"][2]][2:] == [500, 120, 380]
