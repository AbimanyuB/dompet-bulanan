import pytest
from google.auth.exceptions import TransportError

import auth


def sign_in(client, monkeypatch, outcome):
    def verify(credential, _request, audience, **_kwargs):
        assert (credential, audience) == ("token", "test-client")
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(auth.id_token, "verify_oauth2_token", verify)
    return client.post("/api/auth/google", json={"credential": "token"})


def test_every_data_route_needs_a_session(anonymous):
    public = {"/api/config", "/api/auth/google", "/api/auth/logout"}
    checked = 0
    for path, methods in anonymous.app.openapi()["paths"].items():
        if path in public:
            continue
        url = path.replace("{month}", "2026-12").replace("{category_id}", "1")
        url = url.replace("{transaction_id}", "1")
        for method in methods:
            assert anonymous.request(method, url, json={}).status_code == 401, (method, path)
            checked += 1
    assert checked >= 12


def test_allowlisted_account_signs_in_and_out(anonymous, monkeypatch):
    claims = {"email": "Two@Example.com", "email_verified": True, "name": "Two"}
    response = sign_in(anonymous, monkeypatch, claims)
    assert response.status_code == 200
    assert "httponly" in response.headers["set-cookie"].lower()
    assert anonymous.get("/api/auth/me").json()["email"] == "two@example.com"
    anonymous.post("/api/auth/logout")
    assert anonymous.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize(
    ("outcome", "status"),
    [
        ({"email": "stranger@example.com", "email_verified": True}, 403),
        ({"email": "one@example.com", "email_verified": False}, 403),
        ({}, 403),
        (ValueError("bad token"), 401),
        (TransportError("offline"), 503),
    ],
)
def test_other_sign_ins_are_refused(anonymous, monkeypatch, outcome, status):
    assert sign_in(anonymous, monkeypatch, outcome).status_code == status
    assert anonymous.get("/api/auth/me").status_code == 401


def test_removing_an_email_revokes_its_session(client, monkeypatch):
    assert client.get("/api/auth/me").status_code == 200
    monkeypatch.setattr(auth.config, "ALLOWED_EMAILS", frozenset({"two@example.com"}))
    assert client.get("/api/auth/me").status_code == 401


def test_tampered_cookie_is_refused(anonymous):
    anonymous.cookies.set(auth.COOKIE, "forged.value.here")
    assert anonymous.get("/api/auth/me").status_code == 401
