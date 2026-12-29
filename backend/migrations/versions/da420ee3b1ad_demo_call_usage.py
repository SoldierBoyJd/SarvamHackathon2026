"""Bound anonymous demo calls without persisting any conversation content."""

import sqlalchemy as sa
from alembic import op

revision = "da420ee3b1ad"
down_revision = "ef30d7b2c901"


def upgrade():
    op.create_table(
        "demo_call_usage",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("visitor", sa.String(), nullable=False),
        sa.Column("turns", sa.Integer(), nullable=False),
        sa.Column("dubbed", sa.Boolean(), nullable=False),
        sa.Column("reserved", sa.Integer(), nullable=False),
    )
    op.create_index("ix_demo_day_visitor", "demo_call_usage", ["day", "visitor"])


def downgrade():
    op.drop_table("demo_call_usage")
