"""Generate a VAPID pair once, without printing private key material."""

from base64 import urlsafe_b64encode
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def encode(value):
    return urlsafe_b64encode(value).rstrip(b"=").decode()


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / ".env.push.local"
    key = ec.generate_private_key(ec.SECP256R1())
    secret = encode(key.private_numbers().private_value.to_bytes(32, "big"))
    public = encode(
        key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
    )
    with target.open("x", encoding="ascii") as output:
        output.write(f"VAPID_PRIVATE_KEY={secret}\nVAPID_PUBLIC_KEY={public}\n")
    print(
        "Created backend/.env.push.local. Keep this file private and set VAPID_SUBJECT separately."
    )
