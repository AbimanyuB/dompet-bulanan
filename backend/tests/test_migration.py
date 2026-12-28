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
    pockets = client.get("/api/pockets").json()
    assert [(p["id"], p["name"], p["category_id"]) for p in pockets] == [
        (1, "Makan", 1),
        (3, "Hiburan", 3),
    ]
    body = {"name": "Masak mingguan", "category_id": 1, "amount": 5}
    assert client.post("/api/months/2026-12/pockets", json=body).json()["id"] == 4
    assert client.delete("/api/months/2026-12/pockets/1").status_code == 204
