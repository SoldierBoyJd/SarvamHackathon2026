"""Explicit live smoke through the gateway only. Never print content or credentials."""

import argparse
import base64
import getpass
import uuid
from pathlib import Path

import httpx

from app.core import cfg

parser = argparse.ArgumentParser()
parser.add_argument("pcm", type=Path)
parser.add_argument("--consent-to-send-to-sarvam", action="store_true", required=True)
args = parser.parse_args()
if not cfg.base_url.startswith("https://"):
    parser.error("HTTPS required")
response = httpx.post(
    cfg.base_url + "/api/v1/ai/transcribe",
    timeout=45,
    headers={"Origin": cfg.origins[0], "X-Apnaa": "1"},
    cookies={"__Host-apnaa": getpass.getpass("Bound test session: ")},
    json={
        "operation_id": str(uuid.uuid4()),
        "consent_id": str(uuid.uuid4()),
        "share_with_sarvam": True,
        "language": "hi-IN",
        "pcm16": base64.b64encode(args.pcm.read_bytes()).decode(),
    },
)
print(response.status_code)
response.raise_for_status()
print(response.json()["request_id"])
