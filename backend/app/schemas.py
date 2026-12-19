"""Typed response contracts shared by foundation endpoints."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    database: Literal["connected"]
    timestamp: datetime
