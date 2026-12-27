import pytest
from pydantic import ValidationError

from app.core import Settings


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://family.test", ["https://family.test"]),
        ('["https://one.test","https://two.test"]', ["https://one.test", "https://two.test"]),
    ],
)
def test_origins_from_environment(monkeypatch, raw, expected):
    monkeypatch.setenv("ORIGINS", raw)
    assert Settings(_env_file=None).origins == expected


def test_invalid_origin_list(monkeypatch):
    monkeypatch.setenv("ORIGINS", "https://one.test,https://two.test")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
