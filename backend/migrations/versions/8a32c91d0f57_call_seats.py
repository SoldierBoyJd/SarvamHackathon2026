"""Per-device call participation, ring deadlines and history."""

import sqlalchemy as sa
from alembic import op

revision = "8a32c91d0f57"
down_revision = "f542ae18d49c"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "call_seats",
        sa.Column(
            "call_id", sa.Uuid(), sa.ForeignKey("calls.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True, index=True),
        sa.Column("device_id", sa.Uuid(), sa.ForeignKey("devices.id")),
        sa.Column("state", sa.String(), nullable=False),
        sa.Column("expires", sa.DateTime(timezone=True), nullable=False),
        sa.Column("joined", sa.DateTime(timezone=True)),
        sa.Column("departed", sa.DateTime(timezone=True)),
    )


def downgrade():
    op.drop_table("call_seats")
