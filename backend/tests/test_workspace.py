import pytest

PASSWORD = "a long test password"


async def signup(client, email):
    response = await client.post("/api/auth/signup", json={"email": email, "password": PASSWORD})
    assert response.status_code == 201, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}


@pytest.mark.anyio
async def test_private_records_and_rotation(client):
    first = await signup(client, "first@example.com")
    note = await client.post("/api/notes", headers=first, json={
        "symbol": "TCS.NS", "title": "Daily review", "content": "Reviewed volume.", "tag": "Learning"})
    assert note.status_code == 201
    row_id = note.json()["id"]
    old_cookie = client.cookies.get("tradex_refresh")
    refreshed = await client.post("/api/auth/refresh")
    assert refreshed.status_code == 200
    assert client.cookies.get("tradex_refresh") != old_cookie
    second = await signup(client, "second@example.com")
    assert (await client.get("/api/notes", headers=second)).json() == []
    assert (await client.delete("/api/notes/" + str(row_id), headers=second)).status_code == 404
    assert (await client.put("/api/notes/" + str(row_id), headers=first, json={
        "title": "Edited", "content": "Updated", "tag": "Swing"})).status_code == 200
    assert (await client.delete("/api/notes/" + str(row_id), headers=first)).status_code == 200
    assert (await client.get("/api/notes")).status_code == 401


@pytest.mark.anyio
async def test_workspace_validation(client):
    headers = await signup(client, "workspace@example.com")
    assert (await client.post("/api/watchlist", headers=headers, json={"symbol": "TCS.NS"})).status_code == 201
    assert (await client.post("/api/watchlist", headers=headers, json={"symbol": "TCS.NS"})).status_code == 409
    assert (await client.post("/api/watchlist", headers=headers, json={"symbol": "INVALID"})).status_code == 400
    assert (await client.post("/api/trades", headers=headers, json={"symbol": "TCS.NS", "quantity": 2,
        "entry": 100, "stop_loss": 90, "target": 120, "exit_price": 110})).status_code == 201
    report = (await client.get("/api/trades", headers=headers)).json()
    assert report["total_pnl"] == 20
    assert report["win_rate"] == 100
    assert (await client.post("/api/contact", json={"email": "test@example.com", "message": "Presentation feedback."})).status_code == 201


@pytest.mark.anyio
async def test_daily_entries(client):
    headers = await signup(client, "daily@example.com")
    entry = {"symbol": "TCS.NS", "trading_date": "2026-12-18", "open": 100,
             "high": 110, "low": 95, "close": 105, "volume": 1000}
    assert (await client.post("/api/daily-entries", headers=headers, json={**entry, "high": 99})).status_code == 422
    created = await client.post("/api/daily-entries", headers=headers, json=entry)
    assert created.status_code == 201, created.text
    assert (await client.post("/api/daily-entries", headers=headers, json=entry)).status_code == 409
    assert (await client.get("/api/daily-entries", headers=headers)).json()[0]["symbol"] == "TCS.NS"
    assert (await client.delete("/api/daily-entries/" + str(created.json()["id"]), headers=headers)).status_code == 200

