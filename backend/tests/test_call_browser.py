"""Optional end-to-end test against the running ASGI app and a disposable PostgreSQL DB."""

import asyncio
import json
import os
import socket
from pathlib import Path

import pytest
import uvicorn
from starlette.responses import FileResponse
from starlette.staticfiles import StaticFiles
from test_device import register

from app import auth, calls, realtime
from app.core import cfg
from app.main import app


@pytest.mark.skipif(
    not os.getenv("CHROMIUM_PATH"), reason="requires CHROMIUM_PATH and frontend npm install"
)
async def test_browser_call(group, monkeypatch):
    await run_browser(group, monkeypatch, "scripts/calls.integration.mjs")


@pytest.mark.skipif(
    not os.getenv("CHROMIUM_PATH"), reason="requires CHROMIUM_PATH and built frontend"
)
async def test_browser_questions(group, monkeypatch):
    await run_browser(group, monkeypatch, "scripts/questions.integration.mjs")


async def run_browser(group, monkeypatch, script):
    a, b, _, fid = group
    for client in (a, b):
        await register(client)
    chat = await a.post(
        "conversations",
        json={"kind": "direct", "family_id": fid, "participant_ids": [a.uid, b.uid]},
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        setup = {
            "origin": origin,
            "family": fid,
            "conversation": chat.json()["id"],
            "users": [{"id": c.uid, "cookie": c.cookies[auth.cookie]} for c in (a, b)],
        }
        for module in (auth, calls, realtime):
            monkeypatch.setattr(module, "cookie", "apnaa-test")
        monkeypatch.setattr(cfg, "origins", [origin])

        # The browser peers are on the same host. Do not request provider credentials.
        async def local_only():
            return [{"urls": "stun:127.0.0.1:3478"}]

        monkeypatch.setattr(calls, "ice_servers", local_only)
        frontend = Path(__file__).resolve().parents[2] / "frontend"
        assets = StaticFiles(directory=frontend / "dist", check_dir=False)

        async def local_app(scope, receive, send):
            if scope["type"] == "http" and scope["path"] in {"/", "/activities", "/family"}:
                await FileResponse(frontend / "dist/index.html")(scope, receive, send)
            elif scope["type"] == "http" and (
                scope["path"] in {"/sw.js", "/offline.html"} or scope["path"].startswith("/assets/")
            ):
                await assets(scope, receive, send)
            else:
                await app(scope, receive, send)

        server = uvicorn.Server(
            uvicorn.Config(
                local_app,
                log_level="error",
                access_log=False,
                lifespan="off",
                timeout_graceful_shutdown=4,
            )
        )
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            while not server.started:
                if task.done():
                    await task
                    pytest.fail("Local test server stopped")
                await asyncio.sleep(0.05)
            runner = await asyncio.create_subprocess_exec(
                "node", script, cwd=frontend, stdin=asyncio.subprocess.PIPE
            )
            await runner.communicate(json.dumps(setup).encode())
            assert runner.returncode == 0
        finally:
            server.should_exit = True
            await task
