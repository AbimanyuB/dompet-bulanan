def spend(client, amount, category_id=1, date="2026-12-05", note="Belanja"):
    body = {"date": date, "category_id": category_id, "amount": amount, "note": note}
    response = client.post("/api/transactions", json=body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def budget(client, amount, category_id=1, month="2026-12"):
    url = f"/api/months/{month}/budgets/{category_id}"
    assert client.put(url, json={"amount": amount}).status_code == 204


def income(client, amount, month="2026-12"):
    assert client.put(f"/api/months/{month}/income", json={"income": amount}).status_code == 204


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
        "category_id": 3, "budgeted": False, "budget": 0, "spent": 50_000,
    }  # fmt: skip
    assert len(month["transactions"]) == 3


def test_budget_is_replaced_not_added(client):
    budget(client, 100)
    budget(client, 250)
    assert client.get("/api/months/2026-12").json()["total_budget"] == 250
    assert client.delete("/api/months/2026-12/budgets/1").status_code == 204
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
    body = {"date": "2026-12-06", "category_id": 2, "amount": 200, "note": " Kopi "}
    assert client.put(url, json=body).json()["note"] == "Kopi"
    assert client.get("/api/months/2026-12").json()["items"][0]["spent"] == 200
    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 404


def test_invalid_input_is_rejected(client):
    good = {"date": "2026-12-06", "category_id": 1, "amount": 1, "note": "x"}
    for bad in ({"amount": 0}, {"amount": -5}, {"amount": 10**13}, {"note": "  "}, {"date": "x"}):
        assert client.post("/api/transactions", json=good | bad).status_code == 422, bad
    assert client.post("/api/transactions", json=good | {"category_id": 999}).status_code == 404
    assert client.get("/api/months/2026-13").status_code == 422
    assert client.put("/api/months/2026-12/budgets/999", json={"amount": 1}).status_code == 404


def test_category_lifecycle(client):
    assert len(client.get("/api/categories").json()) == 8
    body = {"name": "Anak", "icon": "baby", "color": "rose"}
    category_id = client.post("/api/categories", json=body).json()["id"]
    assert client.post("/api/categories", json=body | {"name": "ANAK"}).status_code == 409
    url = f"/api/categories/{category_id}"
    assert client.put(url, json=body | {"color": "sky"}).json()["color"] == "sky"
    spend(client, 10, category_id)
    assert client.delete(url).status_code == 409
    client.delete(
        f"/api/transactions/{client.get('/api/months/2026-12').json()['transactions'][0]['id']}"
    )
    assert client.delete(url).status_code == 204


def test_analytics_uses_actual_spending_for_finished_months(client):
    income(client, 1_000_000, "2026-11")
    budget(client, 800_000, month="2026-11")
    spend(client, 300_000, date="2026-11-10")
    data = client.get("/api/months/2026-11/analytics").json()
    assert data["trend"][0]["month"] == "2026-06"
    assert data["trend"][-1]["savings"] == 700_000
    assert data["recommendation"]["target_month"] == "2026-12"
