"""Upgrading a version 1 database, which budgeted categories directly."""

import pytest
from sqlalchemy import text

import db

VERSION_1 = """
CREATE TABLE categories (id SERIAL PRIMARY KEY, name VARCHAR(40) NOT NULL UNIQUE,
    icon VARCHAR(20) NOT NULL, color VARCHAR(20) NOT NULL);
CREATE TABLE months (month VARCHAR(7) PRIMARY KEY, income BIGINT NOT NULL CHECK (income >= 0));
CREATE TABLE allocations (month VARCHAR(7) NOT NULL REFERENCES months (month),
    category_id INTEGER NOT NULL REFERENCES categories (id), amount BIGINT NOT NULL,
    PRIMARY KEY (month, category_id));
CREATE TABLE transactions (id SERIAL PRIMARY KEY, date DATE NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories (id), amount BIGINT NOT NULL,
    note VARCHAR(120) NOT NULL);
CREATE INDEX ix_transactions_category_id ON transactions (category_id);
CREATE INDEX ix_transactions_date ON transactions (date);
INSERT INTO categories (name, icon, color)
    VALUES ('Makan', 'utensils', 'peach'), ('Rumah', 'home', 'mint'), ('Hiburan', 'film', 'sky');
INSERT INTO months VALUES ('2026-12', 900);
INSERT INTO allocations VALUES ('2026-12', 1, 500);
INSERT INTO transactions (date, category_id, amount, note)
    VALUES ('2026-12-01', 1, 40, 'Sayur'), ('2026-12-02', 3, 60, 'Bioskop');
"""


@pytest.mark.skipif(db.IS_SQLITE, reason="production runs on Postgres")
def test_version_1_data_is_kept(client):
    db.Base.metadata.drop_all(db.engine)
    with db.engine.begin() as connection:
        connection.execute(text(VERSION_1))
    db.init_db()
    db.init_db()  # every cold start runs it again

    month = client.get("/api/months/2026-12").json()
    assert (month["income"], month["total_budget"], month["total_spent"]) == (900, 500, 100)
    assert {t["note"]: t["pocket_id"] for t in month["transactions"]} == {"Sayur": 1, "Bioskop": 3}
    assert month["sources"] == [{"name": "Pemasukan", "amount": 900}]
    pockets = client.get("/api/pockets").json()
    assert [(p["id"], p["name"], p["category_id"]) for p in pockets] == [
        (1, "Makan", 1),
        (3, "Hiburan", 3),
    ]
    body = {"name": "Masak mingguan", "category_id": 1, "amount": 5}
    assert client.post("/api/months/2026-12/pockets", json=body).json()["id"] == 4
    assert client.delete("/api/months/2026-12/pockets/1?transactions=1").status_code == 204


def test_version_2_data_is_kept(client):
    """Version 2 had neither the version 3 columns nor its tables."""
    pocket = {"name": "Masak", "category_id": 1, "amount": 500}
    pocket_id = client.post("/api/months/2026-12/pockets", json=pocket).json()["id"]
    spent = {"date": "2026-12-05", "pocket_id": pocket_id, "amount": 40, "note": "Sayur"}
    client.post("/api/transactions", json=spent)
    client.put("/api/months/2026-12/income", json={"sources": [{"name": "Gaji", "amount": 900}]})
    goal = {"name": "Darurat", "target": 100, "target_date": None, "milestones": []}
    client.post("/api/goals", json=goal)
    client.post("/api/goals/1/deposits", json={"date": "2026-12-05", "amount": 9, "note": "x"})
    with db.engine.begin() as connection:
        for table, column in db.VERSION_3_COLUMNS:
            if column == "recurring_id" and db.IS_SQLITE:
                continue  # SQLite cannot drop a column that is a foreign key
            connection.execute(text(f"ALTER TABLE {table} DROP COLUMN {column}"))
        if not db.IS_SQLITE:
            connection.execute(text("DROP TABLE recurring, settings"))
    db.init_db()
    db.init_db()

    month = client.get("/api/months/2026-12").json()
    assert (month["total_budget"], month["total_spent"], month["deposited"]) == (500, 40, 9)
    assert month["transactions"][0]["recorded_by"] is None
    assert client.get("/api/goals").json()[0]["saved"] == 9
