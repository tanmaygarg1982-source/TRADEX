"""Owner-scoped workspace records and educational analytics."""
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..dependencies import DB, current_user
from ..models import (ContactMessage, DailyEntry, Holding, Note, Notification, PriceAlert, SavedFilter,
                      Trade, User, WatchlistItem)
from ..services.market import quote, validate_symbol

router = APIRouter(tags=["Workspace"])
Owner = Annotated[User, Depends(current_user)]
Positive = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=4)]


class SymbolInput(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)


class NoteInput(BaseModel):
    symbol: str | None = None
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=10000)
    tag: Literal["Intraday", "Swing", "Positional", "Learning"] = "Learning"


class HoldingInput(SymbolInput):
    quantity: Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=6)]
    average_price: Positive


class TradeInput(SymbolInput):
    side: Literal["Long", "Short"] = "Long"
    quantity: Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=6)]
    entry: Positive
    stop_loss: Positive
    target: Positive
    exit_price: Positive | None = None


class AlertInput(SymbolInput):
    threshold: Positive
    direction: Literal["above", "below"]


class FilterInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    criteria: dict[str, str | float | int] = Field(max_length=20)


class ContactInput(BaseModel):
    email: str = Field(min_length=5, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    message: str = Field(min_length=10, max_length=5000)


class DailyInput(SymbolInput):
    trading_date: date
    open: Positive
    high: Positive
    low: Positive
    close: Positive
    volume: int = Field(ge=0, le=9_000_000_000_000_000_000)

    @model_validator(mode="after")
    def valid_candle(self):
        if self.high < max(self.open, self.close) or self.low > min(self.open, self.close):
            raise ValueError("High and low must contain the open and close.")
        return self


def checked(symbol: str | None) -> str | None:
    if symbol is None:
        return None
    try:
        return validate_symbol(symbol)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None


def serialize(row) -> dict:
    return {column.name: getattr(row, column.name) for column in row.__table__.columns
            if column.name != "user_id"}


def owned(db, model, row_id: int, user: User):
    row = db.scalar(select(model).where(model.id == row_id, model.user_id == user.id))
    if row is None:
        raise HTTPException(404, "Record not found.")
    return row


def create(db, model, user, data):
    values = data.model_dump()
    if "symbol" in values:
        values["symbol"] = checked(values["symbol"])
    row = model(user_id=user.id, **values)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Record already exists.") from None
    db.refresh(row)
    return serialize(row)


def listing(db, model, user):
    return [serialize(row) for row in db.scalars(select(model).where(model.user_id == user.id)
            .order_by(model.id.desc())).all()]


def remove(db, model, row_id, user):
    db.delete(owned(db, model, row_id, user))
    db.commit()
    return {"ok": True}


@router.get("/daily-entries")
def daily_entries(db: DB, user: Owner):
    return listing(db, DailyEntry, user)


@router.post("/daily-entries", status_code=201)
def add_daily(data: DailyInput, db: DB, user: Owner):
    return create(db, DailyEntry, user, data)


@router.put("/daily-entries/{row_id}")
def edit_daily(row_id: int, data: DailyInput, db: DB, user: Owner):
    row = owned(db, DailyEntry, row_id, user)
    values = data.model_dump()
    values["symbol"] = checked(values["symbol"])
    for key, value in values.items():
        setattr(row, key, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A record already exists for that date and symbol.") from None
    return serialize(row)


@router.delete("/daily-entries/{row_id}")
def delete_daily(row_id: int, db: DB, user: Owner):
    return remove(db, DailyEntry, row_id, user)


@router.get("/watchlist")
def watchlist(db: DB, user: Owner):
    return listing(db, WatchlistItem, user)


@router.post("/watchlist", status_code=201)
def add_watch(data: SymbolInput, db: DB, user: Owner):
    return create(db, WatchlistItem, user, data)


@router.delete("/watchlist/{row_id}")
def delete_watch(row_id: int, db: DB, user: Owner):
    return remove(db, WatchlistItem, row_id, user)


@router.get("/portfolio")
def portfolio(db: DB, user: Owner):
    rows = listing(db, Holding, user)
    for row in rows:
        q = quote(row["symbol"])
        row.update(price=q["price"], source=q["source"],
                   value=float(row["quantity"])*q["price"],
                   pnl=(q["price"]-float(row["average_price"]))*float(row["quantity"]),
                   day_change=q["change"]*float(row["quantity"]))
    return {"holdings": rows, "value": sum(r["value"] for r in rows),
            "pnl": sum(r["pnl"] for r in rows), "day_change": sum(r["day_change"] for r in rows)}


@router.post("/portfolio", status_code=201)
def add_holding(data: HoldingInput, db: DB, user: Owner):
    return create(db, Holding, user, data)


@router.get("/portfolio/history")
def portfolio_history(db: DB, user: Owner):
    import pandas as pd
    from ..services.market import history
    holdings = listing(db, Holding, user)
    series = []
    sources = []
    for row in holdings:
        frame, source = history(row["symbol"], "1Y")
        series.append(frame.Close.rename(str(row["id"])) * float(row["quantity"]))
        sources.append(source)
    if not series:
        return {"series": [], "sources": []}
    values = pd.concat(series, axis=1).dropna().sum(axis=1)
    return {"series": [{"time": int(t.timestamp()), "value": float(v)} for t, v in values.items()],
            "sources": sorted(set(sources))}


@router.delete("/portfolio/{row_id}")
def delete_holding(row_id: int, db: DB, user: Owner):
    return remove(db, Holding, row_id, user)


@router.get("/notes")
def notes(db: DB, user: Owner):
    return listing(db, Note, user)


@router.post("/notes", status_code=201)
def add_note(data: NoteInput, db: DB, user: Owner):
    return create(db, Note, user, data)


@router.put("/notes/{row_id}")
def edit_note(row_id: int, data: NoteInput, db: DB, user: Owner):
    row = owned(db, Note, row_id, user)
    values = data.model_dump()
    values["symbol"] = checked(values["symbol"])
    for key, value in values.items():
        setattr(row, key, value)
    db.commit()
    return serialize(row)


@router.delete("/notes/{row_id}")
def delete_note(row_id: int, db: DB, user: Owner):
    return remove(db, Note, row_id, user)


@router.get("/trades")
def trades(db: DB, user: Owner):
    rows = listing(db, Trade, user)
    closed = []
    for row in rows:
        risk = abs(float(row["entry"])-float(row["stop_loss"]))
        row["risk_reward"] = abs(float(row["target"])-float(row["entry"]))/risk if risk else None
        row["pnl"] = None if row["exit_price"] is None else (
            (float(row["exit_price"])-float(row["entry"]))*float(row["quantity"])
            * (1 if row["side"] == "Long" else -1))
        if row["pnl"] is not None:
            closed.append(row["pnl"])
    return {"trades": rows, "win_rate": 100*sum(p > 0 for p in closed)/len(closed) if closed else None,
            "total_pnl": sum(closed)}


@router.post("/trades", status_code=201)
def add_trade(data: TradeInput, db: DB, user: Owner):
    if data.entry == data.stop_loss:
        raise HTTPException(422, "Stop loss must differ from entry.")
    return create(db, Trade, user, data)


@router.delete("/trades/{row_id}")
def delete_trade(row_id: int, db: DB, user: Owner):
    return remove(db, Trade, row_id, user)


@router.put("/trades/{row_id}")
def edit_trade(row_id: int, data: TradeInput, db: DB, user: Owner):
    if data.entry == data.stop_loss:
        raise HTTPException(422, "Stop loss must differ from entry.")
    row = owned(db, Trade, row_id, user)
    values = data.model_dump()
    values["symbol"] = checked(values["symbol"])
    for key, value in values.items():
        setattr(row, key, value)
    db.commit()
    return serialize(row)


@router.get("/filters")
def filters(db: DB, user: Owner):
    return listing(db, SavedFilter, user)


@router.post("/filters", status_code=201)
def add_filter(data: FilterInput, db: DB, user: Owner):
    return create(db, SavedFilter, user, data)


@router.delete("/filters/{row_id}")
def delete_filter(row_id: int, db: DB, user: Owner):
    return remove(db, SavedFilter, row_id, user)


@router.get("/alerts")
def alerts(db: DB, user: Owner):
    rows = db.scalars(select(PriceAlert).where(PriceAlert.user_id == user.id, PriceAlert.active.is_(True))).all()
    for row in rows:
        current = quote(row.symbol)
        price = current["price"]
        if (row.direction == "above" and price >= float(row.threshold)) or (row.direction == "below" and price <= float(row.threshold)):
            row.active = False
            db.add(Notification(user_id=user.id, message=current["source"] + " · " + row.symbol + " reached " + str(price)))
    db.commit()
    return listing(db, PriceAlert, user)


@router.post("/alerts", status_code=201)
def add_alert(data: AlertInput, db: DB, user: Owner):
    return create(db, PriceAlert, user, data)


@router.delete("/alerts/{row_id}")
def delete_alert(row_id: int, db: DB, user: Owner):
    return remove(db, PriceAlert, row_id, user)


@router.get("/notifications")
def notifications(db: DB, user: Owner):
    return listing(db, Notification, user)


@router.put("/notifications/{row_id}/read")
def read_notification(row_id: int, db: DB, user: Owner):
    row = owned(db, Notification, row_id, user)
    row.read = True
    db.commit()
    return {"ok": True}


@router.post("/contact", status_code=201)
def contact(data: ContactInput, request: Request, db: DB):
    from .auth import limit
    limit(request)
    db.add(ContactMessage(**data.model_dump()))
    db.commit()
    return {"ok": True}

