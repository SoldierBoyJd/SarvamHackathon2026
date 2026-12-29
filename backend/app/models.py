from datetime import date, datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    UniqueConstraint,
    text,
)
from sqlalchemy import ForeignKey as FK
from sqlalchemy.orm import Mapped
from sqlalchemy.orm import mapped_column as col

from .core import Base, Record


class User(Record):
    __tablename__ = "users"
    name: Mapped[str] = col(default="")
    username: Mapped[str | None] = col(unique=True)
    discoverable: Mapped[bool] = col(default=False)
    email_lookup: Mapped[str | None] = col(index=True)
    by_email: Mapped[bool] = col(default=False)


class Session(Record):
    __tablename__ = "sessions"
    user_id: Mapped[UUID] = col(FK("users.id"), index=True)
    digest: Mapped[str] = col(unique=True)
    device_id: Mapped[UUID | None] = col(FK("devices.id"), index=True)
    provider_session: Mapped[UUID] = col(index=True, unique=True)
    token_hash: Mapped[str] = col(unique=True)
    provider_expires: Mapped[datetime | None]
    expires: Mapped[datetime]
    revoked: Mapped[bool] = col(default=False)


class Family(Record):
    __tablename__ = "families"
    name: Mapped[str]
    sequence: Mapped[int] = col(BigInteger, default=0)


class Member(Base):
    __tablename__ = "family_members"
    family_id: Mapped[UUID] = col(FK("families.id"), primary_key=True)
    user_id: Mapped[UUID] = col(FK("users.id"), primary_key=True, index=True)
    role: Mapped[str]
    relationship: Mapped[str | None]
    __table_args__ = (
        CheckConstraint("role IN ('owner','administrator','member')"),
        Index("one_owner", "family_id", unique=True, postgresql_where=text("role='owner'")),
    )


class Invite(Record):
    address_hash: Mapped[str | None]
    __tablename__ = "invitations"
    family_id: Mapped[UUID] = col(FK("families.id"), index=True)
    recipient: Mapped[UUID] = col(FK("users.id"), index=True)
    issuer: Mapped[UUID] = col(FK("users.id"))
    state: Mapped[str] = col(default="pending")
    expires: Mapped[datetime]


class HomeLink(Record):
    __tablename__ = "home_links"
    family_id: Mapped[UUID] = col(FK("families.id"), index=True)
    issuer: Mapped[UUID] = col(FK("users.id"))
    code_hash: Mapped[str | None] = col(unique=True)
    token_hash: Mapped[str] = col(unique=True)
    reusable: Mapped[bool]
    expires: Mapped[datetime] = col(index=True)
    state: Mapped[str] = col(default="active")


class JoinRequest(Record):
    __tablename__ = "join_requests"
    link_id: Mapped[UUID] = col(FK("home_links.id"), index=True)
    applicant: Mapped[UUID] = col(FK("users.id"), index=True)
    relationship: Mapped[str]
    state: Mapped[str] = col(default="pending")
    __table_args__ = (UniqueConstraint("link_id", "applicant"),)


class Audit(Record):
    __tablename__ = "audit_events"
    actor: Mapped[UUID] = col(FK("users.id"))
    action: Mapped[str]
    target: Mapped[UUID]


class Device(Record):
    __tablename__ = "devices"
    user_id: Mapped[UUID] = col(FK("users.id"), index=True)
    name: Mapped[str]
    platform: Mapped[str]
    public_identity: Mapped[str] = col(unique=True)
    enc_public_key: Mapped[str | None]
    revoked_at: Mapped[datetime | None]


class FamilyKeyBox(Record):
    __tablename__ = "family_key_boxes"
    family_id: Mapped[UUID] = col(FK("families.id", ondelete="CASCADE"), index=True)
    device_id: Mapped[UUID] = col(FK("devices.id", ondelete="CASCADE"), index=True)
    sender_device_id: Mapped[UUID] = col(FK("devices.id", ondelete="CASCADE"))
    key_id: Mapped[str]
    sender_pub_jwk: Mapped[str]
    wrapped_key: Mapped[str]
    __table_args__ = (UniqueConstraint("family_id", "device_id", "key_id"),)


class Package(Record):
    __tablename__ = "device_key_packages"
    device_id: Mapped[UUID] = col(FK("devices.id"), index=True)
    data: Mapped[str]
    fingerprint: Mapped[str] = col(unique=True)
    consumed: Mapped[bool] = col(default=False)


class Conversation(Record):
    __tablename__ = "conversations"
    family_id: Mapped[UUID] = col(FK("families.id"), index=True)
    kind: Mapped[str]
    __table_args__ = (UniqueConstraint("id", "family_id"),)


class Participant(Base):
    __tablename__ = "conversation_members"
    conversation_id: Mapped[UUID] = col(primary_key=True)
    user_id: Mapped[UUID] = col(primary_key=True, index=True)
    family_id: Mapped[UUID]
    archived: Mapped[bool] = col(default=False)
    __table_args__ = (
        ForeignKeyConstraint(
            ["conversation_id", "family_id"], ["conversations.id", "conversations.family_id"]
        ),
        ForeignKeyConstraint(
            ["family_id", "user_id"],
            ["family_members.family_id", "family_members.user_id"],
            ondelete="CASCADE",
        ),
    )


class Operation(Record):
    __tablename__ = "operation_receipts"
    device_id: Mapped[UUID] = col(FK("devices.id"))
    operation_id: Mapped[UUID]
    fingerprint: Mapped[str]
    family_id: Mapped[UUID] = col(FK("families.id"))
    sequence: Mapped[int] = col(BigInteger)
    __table_args__ = (
        UniqueConstraint("device_id", "operation_id"),
        UniqueConstraint("family_id", "sequence"),
    )


class Message(Record):
    __tablename__ = "encrypted_messages"
    conversation_id: Mapped[UUID] = col(FK("conversations.id"))
    receipt_id: Mapped[UUID] = col(FK("operation_receipts.id"), unique=True)
    ciphertext: Mapped[str]
    sequence: Mapped[int] = col(BigInteger)
    __table_args__ = (Index("history", "conversation_id", "sequence"),)


class Delivery(Base):
    __tablename__ = "message_receipts"
    message_id: Mapped[UUID] = col(FK("encrypted_messages.id"), primary_key=True)
    device_id: Mapped[UUID] = col(FK("devices.id"), primary_key=True)
    state: Mapped[str]


class Attachment(Record):
    __tablename__ = "encrypted_attachments"
    family_id: Mapped[UUID] = col(FK("families.id"), index=True)
    device_id: Mapped[UUID] = col(FK("devices.id"))
    size: Mapped[int]
    finalized: Mapped[bool] = col(default=False)
    __table_args__ = (CheckConstraint("size BETWEEN 32 AND 52428800"),)


class Entry(Record):
    __tablename__ = "family_entries"
    family_id: Mapped[UUID] = col(FK("families.id"))
    author_id: Mapped[UUID] = col(FK("users.id"))
    section: Mapped[str]
    kind: Mapped[str]
    day: Mapped[date]
    version: Mapped[int] = col(default=1)
    completed_at: Mapped[datetime | None]
    __table_args__ = (Index("timeline", "family_id", "section", "day", "id"),)


class Revision(Base):
    __tablename__ = "entry_versions"
    entry_id: Mapped[UUID] = col(FK("family_entries.id"), primary_key=True)
    version: Mapped[int] = col(primary_key=True)
    ciphertext: Mapped[str]


class Link(Base):
    __tablename__ = "entry_media"
    entry_id: Mapped[UUID] = col(FK("family_entries.id"), primary_key=True)
    attachment_id: Mapped[UUID] = col(FK("encrypted_attachments.id"), primary_key=True)


class Answer(Record):
    __tablename__ = "encrypted_activity_responses"
    entry_id: Mapped[UUID] = col(FK("family_entries.id"), index=True)
    author_id: Mapped[UUID] = col(FK("users.id"))
    ciphertext: Mapped[str]


class DemoCallUsage(Record):
    __tablename__ = "demo_call_usage"
    day: Mapped[date]
    visitor: Mapped[str]
    turns: Mapped[int] = col(default=0)
    dubbed: Mapped[bool] = col(default=False)
    reserved: Mapped[int] = col(default=0)
    __table_args__ = (Index("ix_demo_day_visitor", "day", "visitor"),)


class Usage(Record):
    __tablename__ = "ai_requests"
    user_id: Mapped[UUID] = col(FK("users.id"), index=True)
    device_id: Mapped[UUID] = col(FK("devices.id"))
    operation_id: Mapped[UUID]
    consent_id: Mapped[UUID] = col(unique=True)
    kind: Mapped[str] = col(default="transcribe")
    frames: Mapped[int]
    reserved: Mapped[int]
    actual: Mapped[int | None]
    provider_id: Mapped[str | None]
    state: Mapped[str] = col(default="reserved")
    __table_args__ = (
        UniqueConstraint("user_id", "operation_id"),
        CheckConstraint("reserved>0 AND (actual IS NULL OR actual BETWEEN 0 AND reserved)"),
    )


class Call(Record):
    __tablename__ = "calls"
    conversation_id: Mapped[UUID] = col(FK("conversations.id"), index=True)
    caller: Mapped[UUID] = col(FK("users.id"), index=True)
    recipient: Mapped[UUID] = col(FK("users.id"), index=True)
    mode: Mapped[str]
    state: Mapped[str] = col(default="incoming")
    expires: Mapped[datetime]


class CallSeat(Base):
    __tablename__ = "call_seats"
    call_id: Mapped[UUID] = col(FK("calls.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[UUID] = col(FK("users.id"), primary_key=True, index=True)
    device_id: Mapped[UUID | None] = col(FK("devices.id"))
    state: Mapped[str]
    expires: Mapped[datetime]
    joined: Mapped[datetime | None]
    departed: Mapped[datetime | None]


class PushSubscription(Base):
    """Web Push endpoint registered by a device for push notifications."""
    __tablename__ = "push_subscriptions"
    device_id: Mapped[UUID] = col(FK("devices.id", ondelete="CASCADE"), primary_key=True)
    endpoint: Mapped[str] = col(unique=True)
    p256dh: Mapped[str]
    auth: Mapped[str]
    updated_at: Mapped[datetime | None]
    reminder: Mapped[str] = col(default="off", server_default="off")
    reminded_on: Mapped[date | None]
