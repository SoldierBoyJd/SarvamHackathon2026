import logging
from functools import lru_cache
from uuid import UUID

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import Field

from .auth import Auth
from .core import DB, Input, cfg, check
from .devices import bound
from .families import permit
from .models import Attachment

router = APIRouter(prefix="/media")
mime = "application/octet-stream"


@lru_cache(maxsize=1)
def client():
    check(
        cfg.r2_account
        and cfg.r2_bucket
        and cfg.r2_access.get_secret_value()
        and cfg.r2_secret.get_secret_value(),
        503,
        "storage_unconfigured",
    )
    return boto3.client(
        "s3",
        region_name="auto",
        endpoint_url=f"https://{cfg.r2_account}.r2.cloudflarestorage.com",
        aws_access_key_id=cfg.r2_access.get_secret_value(),
        aws_secret_access_key=cfg.r2_secret.get_secret_value(),
        config=Config(
            signature_version="s3v4",
            connect_timeout=3,
            read_timeout=5,
            retries={"max_attempts": 1},
            request_checksum_calculation="when_required",
        ),
    )


class Upload(Input):
    family_id: UUID
    size: int = Field(ge=32, le=52428800, strict=True)


class Grant(Input):
    id: UUID
    url: str
    headers: dict[str, str]
    expires_in: int = 120


def params(a):
    return {"Bucket": cfg.r2_bucket, "Key": f"private/{a.family_id}/{a.id}"}


def delete_objects(fid, attachment_ids):
    """Run after commit. Only remove objects identified in the deleted home's records."""
    for offset in range(0, len(attachment_ids), 1000):
        batch = attachment_ids[offset : offset + 1000]
        try:
            result = client().delete_objects(
                Bucket=cfg.r2_bucket,
                Delete={"Objects": [{"Key": f"private/{fid}/{aid}"} for aid in batch]},
            )
            if not result.get("Errors"):
                continue
        except (BotoCoreError, ClientError, HTTPException):
            pass
        logging.getLogger("uvicorn.error").warning("family_media_cleanup_failed family=%s", fid)


def sign(a, put):
    args = params(a)
    headers = {}
    if put:
        args.update(ContentLength=a.size, ContentType=mime, IfNoneMatch="*")
        headers = {"Content-Type": mime, "If-None-Match": "*"}
    url = client().generate_presigned_url(
        "put_object" if put else "get_object", Params=args, ExpiresIn=120
    )
    return Grant(id=a.id, url=url, headers=headers)


async def authorized(db, s, aid, write=True):
    bound(s)
    a = await db.get(Attachment, aid)
    check(a and (not write or a.device_id == s.device_id), 404, "not_found")
    await permit(db, a.family_id, s.user_id)
    return a


@router.post("/upload-session")
async def upload(body: Upload, s: Auth, db: DB) -> Grant:
    await permit(db, body.family_id, s.user_id)
    a = Attachment(device_id=bound(s), **body.model_dump())
    db.add(a)
    await db.flush()
    return await run_in_threadpool(sign, a, True)


@router.post("/{aid}/retry")
async def retry(aid: UUID, s: Auth, db: DB) -> Grant:
    a = await authorized(db, s, aid)
    check(not a.finalized, 409, "finalized")
    return await run_in_threadpool(sign, a, True)


@router.post("/{aid}/finalize")
async def finalize(aid: UUID, s: Auth, db: DB) -> bool:
    a = await authorized(db, s, aid)
    if not a.finalized:
        try:
            info = await run_in_threadpool(client().head_object, **params(a))
        except ClientError as e:
            check(e.response["ResponseMetadata"]["HTTPStatusCode"] != 404, 409, "incomplete")
            check(False, 503, "storage_unavailable")
        except BotoCoreError:
            check(False, 503, "storage_unavailable")
        check(
            info["ContentLength"] == a.size and info["ContentType"] == mime, 409, "invalid_object"
        )
        a.finalized = True
    return True


@router.post("/{aid}/download-authorisation")
async def download(aid: UUID, s: Auth, db: DB) -> Grant:
    a = await authorized(db, s, aid, False)
    check(a.finalized, 409, "incomplete")
    return await run_in_threadpool(sign, a, False)
