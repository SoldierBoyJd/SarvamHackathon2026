"""Bind rotations to verified Supabase sessions."""

import sqlalchemy as sa
from alembic import op

revision = "ab203ce11000"
down_revision = "129a152ffa83"


def upgrade():
    op.add_column("sessions", sa.Column("provider_session", sa.Uuid(), nullable=True))
    # Legacy rows cannot be mapped back to provider sessions.
    op.execute("UPDATE sessions SET revoked=true, provider_session=id")
    op.alter_column("sessions", "provider_session", nullable=False)
    op.create_index("ix_sessions_provider_session", "sessions", ["provider_session"], unique=True)


def downgrade():
    op.drop_index("ix_sessions_provider_session", table_name="sessions")
    op.drop_column("sessions", "provider_session")
