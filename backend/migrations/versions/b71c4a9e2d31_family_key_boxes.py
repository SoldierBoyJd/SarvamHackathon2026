"""Add per-device ECDH public key and encrypted family key boxes for cross-device E2EE."""

import sqlalchemy as sa
from alembic import op

revision = "b71c4a9e2d31"
down_revision = "8a32c91d0f57"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("devices", sa.Column("enc_public_key", sa.String(), nullable=True))
    op.create_table(
        "family_key_boxes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "family_id",
            sa.Uuid(),
            sa.ForeignKey("families.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "device_id",
            sa.Uuid(),
            sa.ForeignKey("devices.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_device_id",
            sa.Uuid(),
            sa.ForeignKey("devices.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("key_id", sa.String(), nullable=False),
        sa.Column("sender_pub_jwk", sa.String(), nullable=False),
        sa.Column("wrapped_key", sa.String(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("family_id", "device_id", "key_id"),
    )
    op.create_index("ix_family_key_boxes_family_id", "family_key_boxes", ["family_id"])
    op.create_index("ix_family_key_boxes_device_id", "family_key_boxes", ["device_id"])


def downgrade() -> None:
    op.drop_index("ix_family_key_boxes_device_id", table_name="family_key_boxes")
    op.drop_index("ix_family_key_boxes_family_id", table_name="family_key_boxes")
    op.drop_table("family_key_boxes")
    op.drop_column("devices", "enc_public_key")
