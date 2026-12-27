"""Add kind column to ai_requests for multi-operation gateway accounting."""

import sqlalchemy as sa
from alembic import op

revision = "c4d8f21a9b0e"
down_revision = "ab203ce11000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "ai_requests",
        sa.Column("kind", sa.String(), nullable=False, server_default="transcribe"),
    )


def downgrade() -> None:
    op.drop_column("ai_requests", "kind")
