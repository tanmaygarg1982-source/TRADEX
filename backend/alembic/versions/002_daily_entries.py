"""Add user-owned daily OHLCV entries.

Revision ID: 002_daily_entries
Revises: 001_initial
"""
from alembic import op
import sqlalchemy as sa

revision = "002_daily_entries"
down_revision = "001_initial"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "daily_entries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("symbol", sa.String(32), nullable=False),
        sa.Column("trading_date", sa.Date(), nullable=False),
        *[sa.Column(name, sa.Numeric(18, 4), nullable=False) for name in ("open", "high", "low", "close")],
        sa.Column("volume", sa.Integer(), nullable=False),
        sa.UniqueConstraint("user_id", "symbol", "trading_date"),
    )
    op.create_index("ix_daily_entries_user_id", "daily_entries", ["user_id"])


def downgrade():
    op.drop_index("ix_daily_entries_user_id", table_name="daily_entries")
    op.drop_table("daily_entries")
