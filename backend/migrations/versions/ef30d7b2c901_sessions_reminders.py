"""Separate login lifetime from provider expiry and opt in to family reminders."""

import sqlalchemy as sa
from alembic import op

revision = "ef30d7b2c901"
down_revision = "cc51b6e21f90"


def upgrade():
    op.add_column("sessions", sa.Column("provider_expires", sa.DateTime(timezone=True)))
    op.add_column(
        "push_subscriptions",
        sa.Column("reminder", sa.String(), nullable=False, server_default="off"),
    )
    op.add_column("push_subscriptions", sa.Column("reminded_on", sa.Date()))


def downgrade():
    op.execute("UPDATE sessions SET expires = provider_expires WHERE provider_expires IS NOT NULL")
    op.drop_column("push_subscriptions", "reminded_on")
    op.drop_column("push_subscriptions", "reminder")
    op.drop_column("sessions", "provider_expires")
