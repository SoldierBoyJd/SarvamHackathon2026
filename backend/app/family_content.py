"""Family-visible content. Only authorized routes may open these records.

The delimiter cannot occur in legacy canonical base64. A recovered record
retains the original client ciphertext verbatim after the second delimiter.
"""

import json
from functools import lru_cache
from typing import Literal

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from pydantic import SecretStr, model_validator

from .core import Input, cfg, check
from .devices import Binary

PREFIX = "family.v1:"
ROOTS = {"recipe", "tradition", "theme", "question"}


@lru_cache(maxsize=1)
def keyring(keys: SecretStr) -> MultiFernet:
    try:
        return MultiFernet([Fernet(k.strip()) for k in keys.get_secret_value().split(",")])
    except (ValueError, TypeError):
        check(False, 503, "family_key_configuration")


class Content(Input):
    protocol: Literal["mls10", "family-v1"]
    ciphertext: Binary | None = None
    shared: dict | None = None

    @model_validator(mode="after")
    def validate_mode(self):
        if self.protocol == "mls10":
            if not self.ciphertext or self.shared is not None:
                raise ValueError("expected encrypted content")
        elif not self.shared:
            raise ValueError("expected shared content")
        return self


def validate_shared(section, kind, value, reply):
    if section == "activities":
        fields = {"text", "name", "hasMedia"} if reply else {"title", "prompt"}
        required = "text" if reply else "prompt"
        check(isinstance(value.get(required), str) and value[required].strip(), 422, "content")
        check(
            all(isinstance(v, bool if k == "hasMedia" else str) for k, v in value.items()),
            422,
            "content",
        )
    elif section == "events":
        if reply:
            fields = {"name", "attending"}
            check(isinstance(value.get("attending"), bool), 422, "attendance")
        else:
            fields = {"title", "notes", "locationOrMode", "startsAt", "minutes", "dateLabel"}
            check(isinstance(value.get("title"), str) and value["title"].strip(), 422, "title")
        check(
            all(
                type(v) is int if k == "minutes" else isinstance(v, str)
                for k, v in value.items()
                if k != "attending"
            ),
            422,
            "content",
        )
    elif section == "roots" and kind in ROOTS and not reply:
        fields = {"data"}
        data = value.get("data")
        check(
            isinstance(data, dict) and all(isinstance(v, str) for v in data.values()),
            422,
            "root_fields",
        )
    else:
        check(False, 422, "requires_e2ee")
    check(value.keys() <= fields, 422, "unsupported_fields")


def store(body, entry, reply_id=None, original=None):
    if body.protocol == "mls10":
        return body.ciphertext
    validate_shared(entry.section, entry.kind, body.shared, reply_id is not None)
    if entry.section == "activities" and reply_id and not original:
        check(bool(body.shared.get("hasMedia")) == bool(body.ciphertext), 422, "media")
    # Bind the server-readable copy to this specific entry revision or answer.
    identity = [str(entry.family_id), entry.section, str(entry.id), str(reply_id or entry.version)]
    data = json.dumps([identity, body.shared], ensure_ascii=False, separators=(",", ":")).encode()
    check(len(data) + len(body.ciphertext or "") <= 100000, 413, "content_size")
    sealed = keyring(cfg.family_content_keys).encrypt(data).decode()
    return PREFIX + sealed + ":" + (original or body.ciphertext or "")


def read(value, family, section, eid, version_or_reply):
    if not value.startswith(PREFIX):
        return {"protocol": "mls10", "ciphertext": value}
    token, _, original = value[len(PREFIX) :].partition(":")
    try:
        identity, shared = json.loads(keyring(cfg.family_content_keys).decrypt(token.encode()))
    except InvalidToken:
        check(False, 503, "family_key_unavailable")
    check(
        identity == [str(family), section, str(eid), str(version_or_reply)], 503, "content_mismatch"
    )
    return {"protocol": "family-v1", "shared": shared, "ciphertext": original or None}
