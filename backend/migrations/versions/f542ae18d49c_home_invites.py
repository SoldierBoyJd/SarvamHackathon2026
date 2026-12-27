"""Family sharing, private discovery and join approvals."""

import sqlalchemy as sa
from alembic import op

revision = "f542ae18d49c"
down_revision = "c4d8f21a9b0e"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("invitations", sa.Column("address_hash", sa.String()))
    op.add_column("users", sa.Column("username", sa.String(), unique=True))
    op.add_column(
        "users", sa.Column("discoverable", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column("users", sa.Column("email_lookup", sa.String(), index=True))
    op.add_column(
        "users", sa.Column("by_email", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column("family_members", sa.Column("relationship", sa.String()))
    op.create_table(
        "home_links",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("family_id", sa.Uuid(), sa.ForeignKey("families.id"), nullable=False, index=True),
        sa.Column("issuer", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("code_hash", sa.String(), unique=True),
        sa.Column("token_hash", sa.String(), unique=True, nullable=False),
        sa.Column("reusable", sa.Boolean(), nullable=False),
        sa.Column("expires", sa.DateTime(timezone=True), nullable=False, index=True),
        sa.Column("state", sa.String(), nullable=False),
    )
    op.create_table(
        "join_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("link_id", sa.Uuid(), sa.ForeignKey("home_links.id"), nullable=False, index=True),
        sa.Column("applicant", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("relationship", sa.String(), nullable=False),
        sa.Column("state", sa.String(), nullable=False),
        sa.UniqueConstraint("link_id", "applicant"),
    )


def downgrade():
    op.drop_column("invitations", "address_hash")
    op.drop_table("join_requests")
    op.drop_table("home_links")
    op.drop_column("family_members", "relationship")
    for column in ("by_email", "email_lookup", "discoverable", "username"):
        op.drop_column("users", column)
