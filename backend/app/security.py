from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

# Argon2id (OWASP recommended parameters: 64 MiB memory, 3 iterations, 4 lanes).
_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)


def hash_secret(secret: str) -> str:
    """Hash a user-supplied secret or passcode using Argon2id."""
    if not secret:
        raise ValueError("Secret must not be empty")
    return _hasher.hash(secret)


def verify_secret(secret: str, encoded_hash: str) -> bool:
    """Verify a secret against an Argon2id PHC string in constant time."""
    if not secret or not encoded_hash:
        return False
    try:
        return _hasher.verify(encoded_hash, secret)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(encoded_hash: str) -> bool:
    """Return True if an Argon2id hash should be upgraded to current parameters."""
    try:
        return _hasher.check_needs_rehash(encoded_hash)
    except InvalidHashError:
        return True
